// Server-made HTML pages (the unsubscribe page) and security headers for HTML.

const BASE_SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), geolocation=(), payment=()",
};

/**
 * Headers for the app's own HTML. The app ships its own detailed CSP in a
 * <meta> tag; this header only adds what a meta tag cannot (frame-ancestors)
 * and never loosens or fights the app's policy.
 */
export const appHtmlHeaders = () => ({
  ...BASE_SECURITY,
  "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
});

/** Headers for pages the server writes itself: no scripts at all. */
export const pageHeaders = () => ({
  ...BASE_SECURITY,
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
});

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const LOGO = `<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#4a0c1b"/><stop offset="1" stop-color="#050208"/></radialGradient><linearGradient id="x" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5c7a"/><stop offset="1" stop-color="#ff2d55"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#g)"/><circle cx="32" cy="30" r="20" fill="#ff2d55" opacity=".18"/><path d="M20 18 L44 46 M44 18 L20 46" stroke="url(#x)" stroke-width="7" stroke-linecap="round"/></svg>`;

/**
 * state: { ok, emailsOn, email, action, u, t, message }
 */
export function unsubscribePage({ ok, emailsOn, email, changed, u, t, message }) {
  const q = `?u=${encodeURIComponent(u || "")}&t=${encodeURIComponent(t || "")}`;
  let body;
  if (!ok) {
    body = `<h1>This link doesn't work</h1>
      <p class="lead">${esc(message || "The unsubscribe link is broken or the account was deleted.")}</p>
      <p class="small">If you keep getting emails you didn't ask for, reply to one of them and we'll stop them.</p>`;
  } else {
    const status = emailsOn
      ? `<span class="pill on">Emails are ON</span>`
      : `<span class="pill off">Emails are OFF</span>`;
    const note = changed === "off"
      ? `<p class="done">Done. Xeroyo won't email <b>${esc(email)}</b> anymore — not even password codes.</p>`
      : changed === "on"
        ? `<p class="done">Done. Emails for <b>${esc(email)}</b> are back on, so you can get password reset codes again.</p>`
        : "";
    body = `<h1>Xeroyo emails</h1>
      <p class="lead">For <b>${esc(email)}</b></p>
      <div class="status">${status}</div>
      ${note}
      <div class="actions">
        <form method="post" action="/unsubscribe${esc(q)}">
          <input type="hidden" name="action" value="off">
          <button class="btn primary" type="submit"${emailsOn ? "" : " disabled"}>Stop all Xeroyo emails</button>
        </form>
        <form method="post" action="/unsubscribe${esc(q)}">
          <input type="hidden" name="action" value="on">
          <button class="btn ghost" type="submit"${emailsOn ? " disabled" : ""}>Turn emails back on</button>
        </form>
      </div>
      <p class="small">Xeroyo only ever emails you a code when you press <i>Forgot password</i>. If emails are off, we can't send that code — turn them back on here any time.</p>`;
  }
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0a0509">
<meta name="robots" content="noindex">
<title>Xeroyo emails</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%;background:#0a0509;color:#f4eef1;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%}
  body{display:flex;align-items:center;justify-content:center;padding:max(24px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));
    background:radial-gradient(900px 500px at 50% -10%,rgba(255,45,85,.22),transparent 60%),#0a0509}
  .card{width:100%;max-width:440px;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02));border:1px solid rgba(255,45,85,.25);
    border-radius:22px;padding:28px 24px;box-shadow:0 20px 60px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.03) inset;text-align:center}
  .logo{width:64px;height:64px;display:block;margin:0 auto 10px;filter:drop-shadow(0 6px 20px rgba(255,45,85,.45))}
  .brand{letter-spacing:.18em;font-size:12px;color:#ff2d55;font-weight:700;margin:0 0 14px;text-transform:uppercase}
  h1{font-size:24px;margin:0 0 6px}
  .lead{margin:0 0 14px;color:#cdbfc6;word-break:break-word}
  .status{margin:6px 0 16px}
  .pill{display:inline-block;padding:6px 14px;border-radius:999px;font-weight:600;font-size:14px}
  .pill.on{background:rgba(52,199,89,.14);color:#5be088;border:1px solid rgba(52,199,89,.35)}
  .pill.off{background:rgba(255,45,85,.14);color:#ff6b86;border:1px solid rgba(255,45,85,.4)}
  .done{background:rgba(255,45,85,.08);border:1px solid rgba(255,45,85,.22);border-radius:14px;padding:10px 12px;margin:0 0 16px;font-size:15px}
  .actions{display:grid;gap:10px;margin:4px 0 16px}
  form{margin:0}
  .btn{width:100%;min-height:50px;border-radius:14px;font:inherit;font-weight:700;cursor:pointer;border:1px solid transparent;transition:transform .08s,opacity .2s}
  .btn:active{transform:scale(.98)}
  .btn[disabled]{opacity:.38;cursor:default}
  .primary{background:linear-gradient(180deg,#ff4469,#ff2d55);color:#fff;box-shadow:0 8px 24px rgba(255,45,85,.35)}
  .ghost{background:transparent;color:#f4eef1;border-color:rgba(255,255,255,.18)}
  .small{font-size:13px;color:#9d8f96;margin:0}
</style>
</head>
<body>
<main class="card">
  ${LOGO}
  <p class="brand">Xeroyo AI</p>
  ${body}
</main>
</body>
</html>`;
}
