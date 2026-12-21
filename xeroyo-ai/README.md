# Xeroyo AI

<img src="app/icons/icon-512.png" width="160" alt="Xeroyo">

**Xeroyo is a free AI assistant for Windows PCs, iPhones and iPads.** It needs no account and no subscription.

![Xeroyo on a Windows PC, iPhone and iPad](docs/showcase.jpg)

## What Xeroyo can do

| | |
|---|---|
| 💬 **Chat and write** | Answers, explanations, stories, emails, essays, translation, step-by-step math |
| 🧑‍💻 **Code** | Writes, explains and fixes code in any language, with one-click **Copy** |
| 🎨 **Design** | Makes websites, app screens and posters as one HTML file. **Preview** shows them live and **Download** saves them |
| ✨ **Create pictures** | Tap the magic wand ✨, or start a message with “Draw…” or “Create a picture of…” |
| 🖼️ **Read pictures** | Attach, paste or drag in photos and screenshots and ask about them |
| 🌐 **Read web pages** | Paste any link and it reads the page |
| 🎙️ **Voice** | Talk instead of typing, and have answers read aloud |
| 🗂️ **Chats** | Keeps your chat history on your device |

## Download

### 💻 Windows PC
Open the latest **Actions → “Xeroyo apps”** run and download from *Artifacts* at the bottom of the page
(sign in to GitHub first; files are kept for 30 days). To build fresh files, click **Run workflow**:

| File | What it is |
|---|---|
| `Xeroyo-AI-2.1.0-win-x64.exe` | Installer for normal Windows PCs: adds a desktop shortcut and a Start menu entry |
| `Xeroyo-AI-2.1.0-win-arm64.exe` | Installer for ARM Windows laptops (for example Snapdragon) |
| `Xeroyo-AI-2.1.0-portable.exe` | No install: just double-click it |

Works on Windows 10 and 11. The app isn't code-signed yet, so the first time Windows SmartScreen may say
“Windows protected your PC”: click **More info → Run anyway**.

### 📱 iPhone and iPad
You can get Xeroyo on iPhone and iPad in two ways:

**A. The Xeroyo app (`Xeroyo-AI-iOS.ipa`, iOS 16 or newer)**
It isn't on the App Store; that needs a paid Apple Developer account. Install it yourself with your own Apple ID:
1. On a PC, install **Sideloadly** (sideloadly.io) or **AltStore** (altstore.io).
2. Plug in your iPhone or iPad, drag `Xeroyo-AI-iOS.ipa` into Sideloadly, sign in with your Apple ID and click **Start**.
3. On the iPhone: **Settings → General → VPN & Device Management**, tap your Apple ID, then tap **Trust**.
   On iOS 16 and newer, also turn on **Settings → Privacy & Security → Developer Mode**.
4. With a free Apple ID the app must be re-installed every 7 days (AltStore can do it automatically).

**B. No install: the web app (iOS 15.4 or newer)**
1. Open the Xeroyo web link in **Safari** (see *Put the web app online* below; this one is public).
2. Tap **Share** (□↑), then **Add to Home Screen**.
3. Xeroyo opens full-screen from your home screen, like an app.

### Which brain to use (⚙ Settings → Brain)
| Brain | Works on | Notes |
|---|---|---|
| **Free online** | Every PC, iPhone and iPad | Nothing to download. Messages go to the online service (Pollinations by default; you can switch to OpenRouter, Groq or any OpenAI-compatible service). This is the default on devices that can't run the on-device brain |
| **On this device** | Windows PCs with a modern graphics chip; iPhone/iPad on iOS 26+ | Fully private and works offline after a one-time model download (1–6 GB). On iPhone, use the small models |
| **Ollama** | Windows PC | Bigger, smarter models running on your own PC. Install [Ollama](https://ollama.com), run `ollama pull qwen3:8b` |

### Picture maker (⚙ Settings → Picture maker)
| Option | Notes |
|---|---|
| **Free online** (default) | The free Pollinations service (FLUX model). Your picture description is sent to it |
| **On my PC** | Stable Diffusion WebUI or Forge on your own PC: fully private. Start it with `--api --cors-allow-origins=*` |

### Put the web app online (optional, makes a public link)
In GitHub go to **Settings → Pages**, set **Source** to **GitHub Actions**, then run **Actions → “Xeroyo web app”**.
It is published at `https://<your-github-name>.github.io/Darkblood-/`.

## Honest limits
- Free AI models, especially the small on-device ones, make more mistakes than the biggest paid AIs. Check important answers and review code before you run it.
- The free online services can be busy or change their rules. If one stops working, pick another service in Settings.

## For developers
```
xeroyo-ai/
  app/       the app itself (HTML/CSS/JS, no build step), also the web/iPhone version
  desktop/   Windows app (Electron)
  ios-app/   iPhone/iPad app (Capacitor)
```
- Web: `cd xeroyo-ai/app && python3 -m http.server`, then open http://localhost:8000
- Windows: `cd xeroyo-ai/desktop && npm install && npm start`; build with `npm run dist`
- iOS: `cd xeroyo-ai/ios-app && npm install && npm run sync`, then open `ios/App/App.xcodeproj` in Xcode
- Build the Windows and iOS apps on GitHub: Actions → “Xeroyo apps” → Run workflow (nothing is published)

See [SECURITY.md](SECURITY.md) for how Xeroyo protects you.

## Accounts and live sync: the Xeroyo server (v3)

One account works on every device: sign up once (username, email, password), sign in on your PC, iPhone or iPad
with your username **or** email, and chats appear on all of them within about a second. Settings → Account lets
people change their username, email and password; **Forgot password** emails an 8-character code.

The server is in [`server/`](server/) (Node 22+, no build step). See [`server/API.md`](server/API.md).

1. **Host it** somewhere with HTTPS. The repository includes a `Dockerfile` and a Render blueprint
   (`server/render.yaml`). Render's free plan blocks email (SMTP) and has no disk: use its Starter plan with the
   disk, or the free plan with `DATABASE_URL` (free Postgres, e.g. Neon) and `BREVO_API_KEY`/`RESEND_API_KEY` for email.
2. **Set its environment variables** on the host (never in the code):
   - `SMTP_USER` = the Gmail address that sends the codes, `SMTP_PASS` = a Google **app password** for it
   - `PUBLIC_URL` = the server's https address (used in email links)
   - optional: `POLLINATIONS_KEY` or `AI_BASE_URL` + `AI_API_KEY` + `AI_MODEL` for a reliable AI brain with no limits,
     `DATABASE_URL` for Postgres, `SEARCH_API_KEY` (Brave) for better web search
3. **Point the apps at it:** in GitHub, Settings → Secrets and variables → Actions → **Variables**, add
   `XEROYO_SERVER_URL` = the server's https address, then run the **Xeroyo apps** workflow. The new installers
   sign in to that server automatically. (People can also type the address in Settings → Account.)

Run it locally: `cd server && npm install && npm start` (port 8787, also serves the web app). Tests: `npm test`.
