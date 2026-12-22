// Xeroyo "reset your password" email: HTML + plain text.
// Pure functions, no I/O. Table layout + inline styles so it renders the same
// in Gmail (web, iPhone, Android), Apple Mail, Outlook (desktop + web) and
// Yahoo. Dark Xeroyo look, with every background also set through the
// bgcolor attribute so dark-mode inverting clients keep text readable.

export const LOGO_CID = 'xeroyo-logo';

const C = {
  page: '#0a0509',      // outer background
  card: '#160a10',      // card
  cardEdge: '#2a1420',  // hairline borders on the card
  codeBg: '#0d0609',    // code box
  accent: '#ff2d55',    // Xeroyo red
  accentSoft: '#ff8fa6',// red used for small text on dark (contrast 7.9:1)
  text: '#ffffff',
  body: '#e9dfe3',      // main paragraph text (contrast 14:1 on card)
  muted: '#b3a3aa',     // secondary text (contrast 7.6:1 on card)
  faint: '#8f7f86',     // footer text (contrast 5:1 on page)
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',SFMono-Regular,Menlo,Consolas,'Roboto Mono','Courier New',monospace";

/** Escape text for HTML element content and attribute values. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only http(s) links are allowed into href attributes. */
function safeUrl(url) {
  const s = String(url ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

/** Keep usernames sane in the subject/text version: no line breaks, max 40 chars. */
function cleanName(username) {
  const s = String(username ?? '').replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').trim();
  return (s || 'there').slice(0, 40);
}

/** Codes are shown exactly as stored, but strip anything that is not a letter/digit. */
function cleanCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
}

/**
 * Build the reset-code email.
 * @param {object} o
 * @param {string} o.username       account username (escaped here)
 * @param {string} o.code           8-character reset code
 * @param {string} [o.unsubscribeUrl] https link to the unsubscribe page
 * @param {string} [o.appUrl]       public app address, shown in the footer
 * @param {string} [o.logoSrc]      image src for the logo; default `cid:xeroyo-logo`
 *                                  (pass a https URL for APIs without CID support, or '' for no image)
 * @returns {{subject: string, html: string, text: string}}
 */
export function renderResetEmail({ username, code, unsubscribeUrl, appUrl, logoSrc } = {}) {
  const name = cleanName(username);
  const theCode = cleanCode(code);
  const unsub = safeUrl(unsubscribeUrl);
  const app = safeUrl(appUrl);
  const logo = logoSrc === undefined ? `cid:${LOGO_CID}` : String(logoSrc || '');
  const appHost = app ? app.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') : '';

  const subject = `Your Xeroyo code: ${theCode}`;
  const preheader = `Use ${theCode} to reset your Xeroyo password. It works for 15 minutes.`;

  const e = escapeHtml;
  const H = {
    name: e(name),
    code: e(theCode),
    unsub: e(unsub),
    app: e(app),
    appHost: e(appHost),
    logo: e(logo),
    pre: e(preheader),
  };

  // Spacer after the preheader so inbox previews don't pull in body text.
  const preFill = '&#8204;&nbsp;'.repeat(60);

  const logoCell = logo
    ? `<img src="${H.logo}" width="72" height="72" alt="Xeroyo" style="display:block;width:72px;height:72px;border:0;outline:none;text-decoration:none;border-radius:36px;" />`
    : `<div style="width:72px;height:72px;line-height:72px;border-radius:36px;background-color:${C.accent};color:#ffffff;font-family:${FONT};font-size:34px;font-weight:800;text-align:center;">X</div>`;

  const unsubBlock = unsub
    ? `
              <tr>
                <td align="center" style="padding:0 0 14px 0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};">
                  Don&#39;t want emails from Xeroyo?
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0 0 22px 0;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
                    <tr>
                      <td align="center" bgcolor="${C.card}" style="border:1px solid ${C.accent};border-radius:999px;background-color:${C.card};">
                        <a href="${H.unsub}" target="_blank" style="display:inline-block;padding:10px 26px;font-family:${FONT};font-size:14px;line-height:18px;font-weight:600;color:${C.accentSoft};text-decoration:none;border-radius:999px;">Unsubscribe</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>`
    : '';

  const appLine = app
    ? `<a href="${H.app}" target="_blank" style="color:${C.muted};text-decoration:underline;">${H.appHost}</a>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<meta name="color-scheme" content="dark light">
<meta name="supported-color-schemes" content="dark light">
<title>${e(subject)}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>table,td,div,p,a{font-family:Arial,sans-serif !important;} .code{font-family:Consolas,'Courier New',monospace !important;}</style>
<![endif]-->
<style>
  :root { color-scheme: dark light; supported-color-schemes: dark light; }
  body { margin:0 !important; padding:0 !important; width:100% !important; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; mso-table-lspace:0pt; mso-table-rspace:0pt; }
  img { -ms-interpolation-mode:bicubic; }
  a[x-apple-data-detectors] { color:inherit !important; text-decoration:none !important; }
  u + #body a { color:inherit; text-decoration:none; }
  @media only screen and (max-width:600px) {
    .shell { width:100% !important; }
    .gutter { padding-left:12px !important; padding-right:12px !important; }
    .pad { padding-left:24px !important; padding-right:24px !important; }
    .code { font-size:34px !important; line-height:44px !important; letter-spacing:6px !important; padding-left:6px !important; }
    .h1 { font-size:26px !important; line-height:32px !important; }
  }
</style>
</head>
<body id="body" bgcolor="${C.page}" style="margin:0;padding:0;background-color:${C.page};">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:${C.page};">${H.pre}${preFill}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background-color:${C.page};">
  <tr>
    <td align="center" class="gutter" style="padding:32px 16px 40px 16px;">
      <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
      <table role="presentation" class="shell" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:560px;border-collapse:separate;">

        <!-- brand -->
        <tr>
          <td align="center" style="padding:0 0 22px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td valign="middle" style="padding:0 12px 0 0;">${logoCell}</td>
                <td valign="middle" style="font-family:${FONT};font-size:24px;line-height:28px;font-weight:800;letter-spacing:-0.3px;color:${C.text};">
                  Xeroyo <span style="color:${C.accent};">AI</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- card -->
        <tr>
          <td bgcolor="${C.card}" style="background-color:${C.card};border:1px solid ${C.cardEdge};border-top:3px solid ${C.accent};border-radius:20px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
              <tr>
                <td class="pad" style="padding:36px 44px 8px 44px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding:0 0 6px 0;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${C.accentSoft};">
                        Password reset
                      </td>
                    </tr>
                    <tr>
                      <td class="h1" style="padding:0 0 20px 0;font-family:${FONT};font-size:30px;line-height:36px;font-weight:800;letter-spacing:-0.5px;color:${C.text};">
                        Reset your password
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:0 0 10px 0;font-family:${FONT};font-size:16px;line-height:24px;color:${C.body};">
                        Hi ${H.name},
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:0 0 24px 0;font-family:${FONT};font-size:16px;line-height:24px;color:${C.body};">
                        Here is your code to reset your Xeroyo password. Type it in the app where it asks for the code.
                      </td>
                    </tr>

                    <!-- code -->
                    <tr>
                      <td align="center" style="padding:0 0 12px 0;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
                          <tr>
                            <td align="center" bgcolor="${C.codeBg}" style="padding:18px 12px 16px 12px;background-color:${C.codeBg};border:2px solid ${C.accent};border-radius:16px;">
                              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                  <td align="center" style="padding:0 0 6px 0;font-family:${FONT};font-size:11px;line-height:14px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.muted};">Your code</td>
                                </tr>
                                <tr>
                                  <td align="center" class="code" style="padding:0 0 0 10px;font-family:${MONO};font-size:42px;line-height:52px;font-weight:700;letter-spacing:10px;color:${C.text};-webkit-user-select:all;user-select:all;">${H.code}</td>
                                </tr>
                              </table>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding:0 0 26px 0;font-family:${FONT};font-size:13px;line-height:18px;color:${C.muted};">
                        Tip: press and hold the code to copy it.
                      </td>
                    </tr>

                    <tr>
                      <td style="padding:0 0 26px 0;font-family:${FONT};font-size:15px;line-height:23px;color:${C.body};">
                        This code works for <strong style="color:${C.text};">15 minutes</strong>. If you didn&#39;t ask for it, you can ignore this email &mdash; your password stays the same.
                      </td>
                    </tr>

                    <!-- security note -->
                    <tr>
                      <td style="padding:0 0 34px 0;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
                          <tr>
                            <td bgcolor="#1f0f17" style="padding:14px 18px;background-color:#1f0f17;border:1px solid #3a1d2a;border-radius:12px;font-family:${FONT};font-size:14px;line-height:20px;color:${C.body};">
                              &#128274;&nbsp; Xeroyo will never ask for your password.
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- footer -->
        <tr>
          <td align="center" class="pad" style="padding:30px 32px 0 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${unsubBlock}
              <tr>
                <td align="center" style="padding:0 0 8px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint};">
                  You got this email because someone asked to reset the password of the Xeroyo account <strong style="color:${C.muted};">${H.name}</strong>, which uses this email address.
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint};">
                  Xeroyo AI &middot; free AI chat${appLine ? ` &middot; ${appLine}` : ''}
                </td>
              </tr>
            </table>
          </td>
        </tr>

      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td>
  </tr>
</table>
</body>
</html>`;

  const text = [
    'Xeroyo AI - Reset your password',
    '',
    `Hi ${name},`,
    '',
    'Here is your code to reset your Xeroyo password:',
    '',
    `    ${theCode}`,
    '',
    'Type it in the app where it asks for the code.',
    '',
    "This code works for 15 minutes. If you didn't ask for it, you can ignore this email - your password stays the same.",
    '',
    'Xeroyo will never ask for your password.',
    '',
    '--',
    `You got this email because someone asked to reset the password of the Xeroyo account "${name}", which uses this email address.`,
    ...(unsub ? ["Don't want emails from Xeroyo? Unsubscribe: " + unsub] : []),
    ...(app ? ['Xeroyo AI: ' + app] : []),
    '',
  ].join('\n');

  return { subject, html, text };
}
