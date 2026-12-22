// Renders the reset email to PNG screenshots for docs/ and design review.
// Usage: node server/email/screenshots.cjs [outDir]
// Needs Playwright (any global or local install).
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

(async () => {
  const { chromium, devices } = require('playwright');
  const { renderResetEmail } = await import(pathToFileURL(path.join(__dirname, 'template.js')).href);
  const outDir = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'docs'));
  fs.mkdirSync(outDir, { recursive: true });

  const logo = fs.readFileSync(path.join(__dirname, 'logo.png')).toString('base64');
  const { html } = renderResetEmail({
    username: 'alex',
    code: 'K7QM4XP9',
    unsubscribeUrl: 'https://xeroyo.example.com/unsubscribe?u=u_123&t=abc',
    appUrl: 'https://xeroyo.example.com',
  });
  const page = html.replace('cid:xeroyo-logo', `data:image/png;base64,${logo}`);

  const browser = await chromium.launch();
  const shots = [
    { file: 'email-reset-code.png', ctx: { viewport: { width: 800, height: 900 }, deviceScaleFactor: 2 } },
    { file: 'email-reset-code-iphone.png', ctx: { ...devices['iPhone 15 Pro Max'] } },
  ];
  if (process.env.EMAIL_SHOT_INVERT) {
    // Rough imitation of a client that force-inverts colours (Gmail app dark mode on light emails).
    shots.push({ file: 'email-reset-code-inverted.png', ctx: { ...devices['iPhone 15 Pro Max'] }, invert: true });
  }
  for (const s of shots) {
    const ctx = await browser.newContext(s.ctx);
    const p = await ctx.newPage();
    await p.setContent(page, { waitUntil: 'load' });
    if (s.invert) await p.addStyleTag({ content: 'html{filter:invert(1) hue-rotate(180deg)} img{filter:invert(1) hue-rotate(180deg)}' });
    await p.screenshot({ path: path.join(outDir, s.file), fullPage: true });
    await ctx.close();
    console.log('wrote', path.join(outDir, s.file));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
