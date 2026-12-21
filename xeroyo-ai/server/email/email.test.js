// Run: node --test   (from server/ or server/email/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { renderResetEmail, sendResetCode, emailConfigured, transportKind, escapeHtml } from './index.js';

const EMAIL_VARS = ['EMAIL_PREVIEW_DIR', 'BREVO_API_KEY', 'RESEND_API_KEY', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'PUBLIC_URL'];
function withEnv(vars, fn) {
  const saved = Object.fromEntries(EMAIL_VARS.map((k) => [k, process.env[k]]));
  for (const k of EMAIL_VARS) delete process.env[k];
  Object.assign(process.env, vars);
  const restore = () => {
    for (const k of EMAIL_VARS) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  };
  let out;
  try { out = fn(); } catch (e) { restore(); throw e; }
  if (out && typeof out.then === 'function') return out.finally(restore);
  restore();
  return out;
}

const UNSUB = 'https://xeroyo.example.com/unsubscribe?u=u_abc&t=deadbeef';

test('escapeHtml escapes the five HTML characters', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('renderResetEmail: subject, code, greeting, unsubscribe, footer', () => {
  const r = renderResetEmail({ username: 'alex', code: 'ABCD2345', unsubscribeUrl: UNSUB, appUrl: 'https://xeroyo.example.com' });
  assert.equal(r.subject, 'Your Xeroyo code: ABCD2345');
  assert.match(r.html, /Reset your password/);
  assert.match(r.html, /Hi alex,/);
  assert.match(r.html, />ABCD2345</);
  assert.match(r.html, /works for <strong[^>]*>15 minutes<\/strong>/);
  assert.match(r.html, /Xeroyo will never ask for your password\./);
  assert.match(r.html, /Unsubscribe<\/a>/);
  // & in the URL must be &amp; inside the attribute
  assert.ok(r.html.includes('href="https://xeroyo.example.com/unsubscribe?u=u_abc&amp;t=deadbeef"'));
  assert.match(r.html, /src="cid:xeroyo-logo"/);
  assert.match(r.html, /class="code"/);
  // hidden preheader
  assert.match(r.html, /display:none[^>]*>Use ABCD2345 to reset your Xeroyo password/);
  assert.ok(Buffer.byteLength(r.html) < 60_000, 'stays well under Gmail\'s 102 KB clipping limit');
});

test('renderResetEmail escapes a malicious username (HTML injection)', () => {
  const evil = '<script>alert(1)</script><img src=x onerror="steal()">"\'&';
  const r = renderResetEmail({ username: evil, code: 'ABCD2345', unsubscribeUrl: UNSUB });
  assert.ok(!r.html.includes('<script>'));
  assert.ok(!r.html.includes('<img src=x'));
  assert.ok(!r.html.includes('onerror="steal()"'));
  assert.ok(r.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  // subject never carries the username, so no header injection through it
  assert.equal(r.subject, 'Your Xeroyo code: ABCD2345');
});

test('renderResetEmail ignores non-http links and junk in the code', () => {
  const r = renderResetEmail({ username: 'a', code: 'ab<cd>23 45', unsubscribeUrl: 'javascript:alert(1)', appUrl: 'data:text/html,x' });
  assert.ok(!r.html.includes('javascript:'));
  assert.ok(!r.html.includes('data:text/html'));
  assert.ok(!r.html.includes('Unsubscribe</a>'), 'no unsubscribe button without a real link');
  assert.equal(r.subject, 'Your Xeroyo code: ABCD2345');
});

test('renderResetEmail logoSrc: https URL or none', () => {
  const a = renderResetEmail({ username: 'a', code: 'ABCD2345', logoSrc: 'https://x.example/icons/icon-192.png' });
  assert.match(a.html, /src="https:\/\/x\.example\/icons\/icon-192\.png"/);
  const b = renderResetEmail({ username: 'a', code: 'ABCD2345', logoSrc: '' });
  assert.ok(!/<img /.test(b.html));
});

test('plain-text version has the same content', () => {
  const r = renderResetEmail({ username: 'alex', code: 'ABCD2345', unsubscribeUrl: UNSUB, appUrl: 'https://xeroyo.example.com' });
  assert.ok(!/<[a-z]/i.test(r.text), 'no HTML tags');
  assert.match(r.text, /Reset your password/);
  assert.match(r.text, /Hi alex,/);
  assert.match(r.text, /^ {4}ABCD2345$/m);
  assert.match(r.text, /15 minutes/);
  assert.match(r.text, /never ask for your password/);
  assert.ok(r.text.includes(`Unsubscribe: ${UNSUB}`));
});

test('emailConfigured / transportKind follow the env vars', () => {
  withEnv({}, () => { assert.equal(emailConfigured(), false); assert.equal(transportKind(), null); });
  withEnv({ SMTP_USER: 'someone@example.com' }, () => assert.equal(emailConfigured(), false));
  withEnv({ SMTP_USER: 'someone@example.com', SMTP_PASS: 'abcd efgh ijkl mnop' }, () => assert.equal(transportKind(), 'smtp'));
  withEnv({ RESEND_API_KEY: 'k', SMTP_USER: 'a@b.c', SMTP_PASS: 'p' }, () => assert.equal(transportKind(), 'resend'));
  withEnv({ BREVO_API_KEY: 'k', RESEND_API_KEY: 'k' }, () => assert.equal(transportKind(), 'brevo'));
  withEnv({ EMAIL_PREVIEW_DIR: '/tmp/x', BREVO_API_KEY: 'k' }, () => assert.equal(transportKind(), 'preview'));
});

test('sendResetCode throws NOT_CONFIGURED with no transport', async () => {
  await withEnv({}, async () => {
    await assert.rejects(sendResetCode({ to: 'a@example.com', username: 'a', code: 'ABCD2345' }), (e) => e.code === 'NOT_CONFIGURED');
  });
});

test('preview transport writes .html, .eml and .json', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'xeroyo-mail-'));
  try {
    await withEnv({ EMAIL_PREVIEW_DIR: dir, SMTP_USER: 'sender@example.com', PUBLIC_URL: 'https://xeroyo.example.com' }, async () => {
      const res = await sendResetCode({ to: 'alex@example.com', username: 'alex<b>', code: 'QWER5678', unsubscribeUrl: UNSUB });
      assert.equal(res.transport, 'preview');
      const files = (await readdir(dir)).sort();
      assert.equal(files.length, 3);
      const json = files.find((f) => f.endsWith('.json'));
      const eml = files.find((f) => f.endsWith('.eml'));
      const html = files.find((f) => f.endsWith('.html'));
      assert.match(json, /^\d+-alex@example\.com\.json$/);

      const data = JSON.parse(await readFile(path.join(dir, json), 'utf8'));
      assert.deepEqual(data, { to: 'alex@example.com', subject: 'Your Xeroyo code: QWER5678', code: 'QWER5678' });

      const page = await readFile(path.join(dir, html), 'utf8');
      assert.ok(page.includes('data:image/png;base64,'), 'logo inlined so the preview opens in a browser');
      assert.ok(page.includes('alex&lt;b&gt;'));

      // unfold folded header lines before matching
      const mime = (await readFile(path.join(dir, eml), 'utf8')).replace(/\r?\n[ \t]+/g, ' ');
      assert.match(mime, /^Subject: Your Xeroyo code: QWER5678$/m);
      assert.match(mime, /^From: Xeroyo AI <sender@example\.com>$/m);
      assert.match(mime, /^To: alex@example\.com$/m);
      assert.match(mime, /^List-Unsubscribe: <https:\/\/xeroyo\.example\.com\/unsubscribe\?u=u_abc&t=deadbeef>, <mailto:sender@example\.com\?subject=unsubscribe>$/m);
      assert.match(mime, /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m);
      assert.match(mime, /^Auto-Submitted: auto-generated$/m);
      assert.match(mime, /^X-Entity-Ref-ID: [0-9a-f-]{36}$/m);
      assert.match(mime, /^Message-ID: <[^@\s]+@example\.com>$/m);
      assert.match(mime, /^X-Priority: 1/m);
      assert.match(mime, /^Importance: High$/mi);
      assert.match(mime, /^Content-Type: multipart\/alternative/m);
      assert.match(mime, /^Content-Type: multipart\/related/m);
      assert.match(mime, /^Content-Type: text\/plain/m);
      assert.match(mime, /^Content-Type: text\/html/m);
      assert.match(mime, /^Content-Id: <xeroyo-logo>$/mi);
      assert.match(mime, /^Content-Disposition: inline; filename=xeroyo\.png$/m);
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sendResetCode rejects a bad address', async () => {
  await withEnv({ EMAIL_PREVIEW_DIR: '/tmp/never-used' }, async () => {
    await assert.rejects(sendResetCode({ to: 'nope', username: 'a', code: 'ABCD2345' }), (e) => e.code === 'BAD_ADDRESS');
    await assert.rejects(sendResetCode({ to: 'a@b.com\r\nBcc: x@y.z', username: 'a', code: 'ABCD2345' }), (e) => e.code === 'BAD_ADDRESS');
  });
});
