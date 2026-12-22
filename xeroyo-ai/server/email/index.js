// Xeroyo email sender (forgot-password codes).
//
// Picks a transport from environment variables, first match wins:
//   EMAIL_PREVIEW_DIR          write .html/.eml/.json files there, send nothing (tests)
//   BREVO_API_KEY              Brevo HTTPS API   (sender: MAIL_FROM or SMTP_USER)
//   RESEND_API_KEY             Resend HTTPS API  (sender: MAIL_FROM)
//   SMTP_USER + SMTP_PASS      SMTP via nodemailer (default smtp.gmail.com:465, Google app password)
// Common: MAIL_FROM_NAME (default "Xeroyo AI"), PUBLIC_URL (links + logo URL for HTTPS APIs).
//
// No address or password is ever stored in this folder: everything comes from env vars.

import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderResetEmail, LOGO_CID, escapeHtml } from './template.js';

export { renderResetEmail, escapeHtml };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.join(HERE, 'logo.png');
let logoBuffer = null;
function logo() {
  if (!logoBuffer) logoBuffer = readFileSync(LOGO_PATH);
  return logoBuffer;
}

const env = (k) => (process.env[k] ?? '').trim();

/** Which transport the current environment selects, or null. */
export function transportKind() {
  if (env('EMAIL_PREVIEW_DIR')) return 'preview';
  if (env('BREVO_API_KEY')) return 'brevo';
  if (env('RESEND_API_KEY')) return 'resend';
  if (env('SMTP_USER') && env('SMTP_PASS')) return 'smtp';
  return null;
}

/** True when some way of sending email is configured. */
export function emailConfigured() {
  return transportKind() !== null;
}

function notConfigured() {
  const err = new Error('Email sending is not set up on this server (set SMTP_USER and SMTP_PASS).');
  err.code = 'NOT_CONFIGURED';
  return err;
}

function fromName() {
  // Quotes/newlines would break the header; keep it simple.
  return (env('MAIL_FROM_NAME') || 'Xeroyo AI').replace(/["\r\n<>]/g, '').slice(0, 60);
}

function fromAddress(kind) {
  if (kind === 'resend') return env('MAIL_FROM') || 'onboarding@resend.dev';
  return env('MAIL_FROM') || env('SMTP_USER') || 'no-reply@localhost';
}

function domainOf(address) {
  const m = /@([^>\s]+)>?\s*$/.exec(address || '');
  if (m) return m[1].toLowerCase();
  try { return new URL(env('PUBLIC_URL')).hostname || 'localhost'; } catch { return 'localhost'; }
}

function publicUrl() {
  return env('PUBLIC_URL').replace(/\/+$/, '');
}

/** Build the extra headers that every transport sends. */
function buildHeaders({ unsubscribeUrl, oneClickUrl, kind }) {
  const headers = {
    'Auto-Submitted': 'auto-generated',
    'X-Entity-Ref-ID': randomUUID(),
  };
  const parts = [];
  const httpUrl = oneClickUrl || unsubscribeUrl;
  if (httpUrl && /^https?:\/\//i.test(httpUrl)) parts.push(`<${httpUrl}>`);
  const mailbox = env('SMTP_USER') || env('MAIL_FROM');
  if (mailbox && /@/.test(mailbox)) parts.push(`<mailto:${mailbox}?subject=unsubscribe>`);
  if (parts.length) headers['List-Unsubscribe'] = parts.join(', ');
  if (httpUrl && /^https?:\/\//i.test(httpUrl)) headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  if (kind !== 'smtp' && kind !== 'preview') {
    // nodemailer adds these itself via `priority: 'high'`.
    headers['X-Priority'] = '1 (Highest)';
    headers['Importance'] = 'high';
  }
  return headers;
}

// ---------- nodemailer (SMTP + preview) ----------

let nodemailerMod = null;
async function nodemailer() {
  if (nodemailerMod) return nodemailerMod;
  try {
    const m = await import('nodemailer');
    nodemailerMod = m.default || m;
    return nodemailerMod;
  } catch (e) {
    const err = new Error('The "nodemailer" package is missing. Run `npm install` in the server folder.');
    err.code = 'NOT_CONFIGURED';
    err.cause = e;
    throw err;
  }
}

let smtpCache = { key: '', transporter: null };
async function smtpTransporter() {
  const host = env('SMTP_HOST') || 'smtp.gmail.com';
  const port = Number(env('SMTP_PORT') || 465);
  const user = env('SMTP_USER');
  const pass = env('SMTP_PASS').replace(/\s+/g, ''); // Google shows app passwords as "abcd efgh ijkl mnop"
  const key = `${host}|${port}|${user}|${pass.length}|${pass.slice(-2)}`;
  if (smtpCache.transporter && smtpCache.key === key) return smtpCache.transporter;
  if (smtpCache.transporter) try { smtpCache.transporter.close(); } catch { /* ignore */ }
  const nm = await nodemailer();
  const transporter = nm.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    pool: true,
    maxConnections: 2,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  smtpCache = { key, transporter };
  return transporter;
}

let streamTransporter = null;
async function mimeBuilder() {
  if (!streamTransporter) {
    const nm = await nodemailer();
    streamTransporter = nm.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  }
  return streamTransporter;
}

function nodemailerMessage({ to, rendered, headers, kind }) {
  const from = fromAddress(kind);
  return {
    from: { name: fromName(), address: from },
    to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    priority: 'high',
    messageId: `<${Date.now().toString(36)}.${randomBytes(8).toString('hex')}@${domainOf(from)}>`,
    headers,
    attachments: [{
      filename: 'xeroyo.png',
      content: logo(),
      contentType: 'image/png',
      cid: LOGO_CID,
      contentDisposition: 'inline',
    }],
  };
}

// ---------- HTTPS APIs ----------

async function postJson(url, headers, body, label) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    const err = new Error(`${label}: could not reach the email service (${e.message}).`);
    err.code = 'SEND_FAILED';
    throw err;
  }
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* not json */ }
  if (!res.ok) {
    const why = (data && (data.message || data.error || data.code)) || raw.slice(0, 200);
    const err = new Error(`${label} refused the email (HTTP ${res.status}): ${why}`);
    err.code = 'SEND_FAILED';
    err.status = res.status;
    throw err;
  }
  return data || {};
}

function apiLogoSrc() {
  const base = publicUrl();
  return base ? `${base}/icons/icon-192.png` : '';
}

async function sendBrevo({ to, username, code, unsubscribeUrl, oneClickUrl }) {
  // Brevo has no CID inline images: the logo is loaded from PUBLIC_URL.
  const rendered = renderResetEmail({ username, code, unsubscribeUrl, appUrl: publicUrl(), logoSrc: apiLogoSrc() });
  const headers = buildHeaders({ unsubscribeUrl, oneClickUrl, kind: 'brevo' });
  const data = await postJson('https://api.brevo.com/v3/smtp/email', { 'api-key': env('BREVO_API_KEY') }, {
    sender: { name: fromName(), email: fromAddress('brevo') },
    to: [{ email: to, name: String(username || '').slice(0, 60) || undefined }],
    subject: rendered.subject,
    htmlContent: rendered.html,
    textContent: rendered.text,
    headers,
    tags: ['password-reset'],
  }, 'Brevo');
  return { transport: 'brevo', messageId: data.messageId || null };
}

async function sendResend({ to, username, code, unsubscribeUrl, oneClickUrl }) {
  // Resend supports inline images through attachments[].content_id.
  const rendered = renderResetEmail({ username, code, unsubscribeUrl, appUrl: publicUrl() });
  const headers = buildHeaders({ unsubscribeUrl, oneClickUrl, kind: 'resend' });
  const data = await postJson('https://api.resend.com/emails', { authorization: `Bearer ${env('RESEND_API_KEY')}` }, {
    from: `${fromName()} <${fromAddress('resend')}>`,
    to: [to],
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers,
    attachments: [{ filename: 'xeroyo.png', content: logo().toString('base64'), content_id: LOGO_CID }],
    tags: [{ name: 'category', value: 'password_reset' }],
  }, 'Resend');
  return { transport: 'resend', messageId: data.id || null };
}

// ---------- preview ----------

function safeFilePart(s) {
  return String(s).replace(/[^A-Za-z0-9@._-]+/g, '_').slice(0, 80);
}

async function sendPreview({ to, username, code, unsubscribeUrl, oneClickUrl }) {
  const dir = path.resolve(env('EMAIL_PREVIEW_DIR'));
  await mkdir(dir, { recursive: true });
  const rendered = renderResetEmail({ username, code, unsubscribeUrl, appUrl: publicUrl() });
  const headers = buildHeaders({ unsubscribeUrl, oneClickUrl, kind: 'preview' });
  const msg = nodemailerMessage({ to, rendered, headers, kind: 'preview' });
  const info = await (await mimeBuilder()).sendMail(msg);

  const base = path.join(dir, `${Date.now()}-${safeFilePart(to)}`);
  // The .html preview embeds the logo as a data URL so it opens in any browser.
  const viewable = rendered.html.replace(`cid:${LOGO_CID}`, `data:image/png;base64,${logo().toString('base64')}`);
  await Promise.all([
    writeFile(`${base}.html`, viewable),
    writeFile(`${base}.eml`, info.message),
    writeFile(`${base}.json`, JSON.stringify({ to, subject: rendered.subject, code: String(code) }, null, 2)),
  ]);
  return { transport: 'preview', messageId: info.messageId, files: [`${base}.html`, `${base}.eml`, `${base}.json`] };
}

// ---------- SMTP ----------

async function sendSmtp({ to, username, code, unsubscribeUrl, oneClickUrl }) {
  const rendered = renderResetEmail({ username, code, unsubscribeUrl, appUrl: publicUrl() });
  const headers = buildHeaders({ unsubscribeUrl, oneClickUrl, kind: 'smtp' });
  const transporter = await smtpTransporter();
  try {
    const info = await transporter.sendMail(nodemailerMessage({ to, rendered, headers, kind: 'smtp' }));
    return { transport: 'smtp', messageId: info.messageId };
  } catch (e) {
    const err = new Error(e.code === 'EAUTH'
      ? 'The email account refused the login. Check SMTP_USER and the Google app password in SMTP_PASS.'
      : `Could not send the email (${e.message}).`);
    err.code = e.code === 'EAUTH' ? 'EAUTH' : 'SEND_FAILED';
    err.cause = e;
    throw err;
  }
}

/**
 * Send the forgot-password code.
 * @param {object} o
 * @param {string} o.to              recipient address
 * @param {string} o.username        account username
 * @param {string} o.code            the reset code
 * @param {string} [o.unsubscribeUrl] page link shown in the email
 * @param {string} [o.oneClickUrl]   RFC 8058 POST target for List-Unsubscribe (defaults to unsubscribeUrl)
 * @returns {Promise<{transport: string, messageId: string|null, files?: string[]}>}
 */
export async function sendResetCode({ to, username, code, unsubscribeUrl, oneClickUrl } = {}) {
  const kind = transportKind();
  if (!kind) throw notConfigured();
  if (!to || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(String(to))) {
    const err = new Error('That email address does not look right.');
    err.code = 'BAD_ADDRESS';
    throw err;
  }
  if (!code) throw new Error('sendResetCode needs a code.');
  const args = { to: String(to).trim(), username, code, unsubscribeUrl, oneClickUrl: oneClickUrl || unsubscribeUrl };
  switch (kind) {
    case 'preview': return sendPreview(args);
    case 'brevo': return sendBrevo(args);
    case 'resend': return sendResend(args);
    case 'smtp': return sendSmtp(args);
    default: throw notConfigured();
  }
}
