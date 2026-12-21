# Xeroyo AI

<img src="app/icons/icon-512.png" width="160" alt="Xeroyo">

**Xeroyo is a free AI assistant that runs on your own device.** It needs no account, no API key and no subscription.
It downloads an open-source AI model once, then thinks on your own graphics chip, so your chats stay on your device.

![Xeroyo on a PC and an iPhone](docs/showcase.jpg)

## What Xeroyo can do

| | |
|---|---|
| 💬 **Chat and write** | Answers, explanations, stories, emails and essays, plus translation and step-by-step math |
| 🧑‍💻 **Code** | Writes, explains and fixes code in any language, with one-click **Copy** |
| 🎨 **Design** | Makes websites, app screens and posters as one HTML file. Click **Preview** to see them live, or **Download** to keep them |
| 🖼️ **Read pictures** | Attach, paste or drag in photos and screenshots and ask about them |
| 🌐 **Read web pages** | Paste any link and it reads the page for you |
| 🎙️ **Voice** | Talk instead of typing, and have answers read aloud |
| 🗂️ **Chats** | Keeps your chat history on your device, with a new chat whenever you want |

## Get it

### 💻 PC: Windows, Mac or Linux (desktop app)
Download the installer from the repository's **Releases** page, or from the latest
**Actions → "Xeroyo desktop app"** run (under *Artifacts*):

| Computer | File |
|---|---|
| Windows | `Xeroyo-AI-…-win-x64.exe` (installer) or `Xeroyo-AI-…-portable.exe` (no install) |
| Mac (Apple Silicon) | `Xeroyo-AI-…-mac-arm64.dmg` |
| Mac (Intel) | `Xeroyo-AI-…-mac-x64.dmg` |
| Linux | `.AppImage` or `.deb` |

The apps aren't code-signed yet, so the first time you open them:
- **Windows:** if SmartScreen appears, click *More info → Run anyway*.
- **Mac:** right-click the app, choose *Open*, then click *Open* again.

The desktop app reads web pages directly, with no outside reader service in between.

### 📱 iPhone and iPad
Xeroyo installs as a home-screen app straight from Safari. No App Store is needed.
1. Open the Xeroyo web link in **Safari** (see *Put it online* below).
2. Tap **Share** (□↑), then **Add to Home Screen**.
3. Open Xeroyo from your home screen. It runs full-screen like a normal app.

The built-in brain needs **iOS 26 or newer**, which supports WebGPU. Phones have less memory, so use the
**Qwen 3.5 0.8B** or **Llama 3.2 1B** model (Xeroyo picks one automatically on iPhone).

### 🌍 Any browser
Open the web link in Chrome or Edge on a PC, or in Chrome on Android. Click **Install app** in the sidebar
to add it to your desktop or home screen.

### Put it online (one-time setup)
1. In the GitHub repository go to **Settings → Pages**, and set **Source** to **GitHub Actions**.
2. Merge the code into `main`. The **"Xeroyo web app"** workflow publishes it to
   `https://<your-github-name>.github.io/Darkblood-/`.

## Using it
1. Click **Wake Xeroyo**. The first time, it downloads the model (about 1–6 GB). After that it loads from your device and works offline.
2. Type, talk 🎙️, attach a picture 📎 or paste a link.
3. Open ⚙ **Settings** to change the model or Xeroyo's personality.

### Brains (pick in Settings)
| Model | Download | Good for |
|---|---|---|
| Qwen 3.5 4B (PC default) | ≈3.9 GB | everything |
| Qwen 3.5 9B | ≈6.4 GB | smartest; needs a strong graphics card |
| Qwen 2.5 Coder 7B | ≈5.1 GB | programming |
| Qwen 3.5 2B / Llama 3.2 3B | ≈2.2 GB | fast |
| Qwen 3.5 0.8B / Llama 3.2 1B | ≈1 GB | phones and older PCs |
| Phi 3.5 Vision | ≈4.5 GB | reading pictures (loads automatically when you attach one) |

### Even bigger brains with Ollama (optional, also free)
1. Install [Ollama](https://ollama.com), then run `ollama pull qwen3:8b` and `ollama pull llama3.2-vision`.
2. Start it with `OLLAMA_ORIGINS=* ollama serve`.
3. In Settings choose **Ollama**.

## Honest limits
Xeroyo runs small open-source models on your own hardware. That keeps it free and private, but it is not as
strong as large cloud AIs: expect more mistakes on hard reasoning, long documents and big coding projects.
Bigger models and Ollama help.

## For developers
```
xeroyo-ai/
  app/        the app (plain HTML/CSS/JS, no build step) → also the iPhone/web version
  desktop/    Electron wrapper → Windows/Mac/Linux installers
```
- Run the web app: `cd xeroyo-ai/app && python3 -m http.server`, then open http://localhost:8000
- Run the desktop app: `cd xeroyo-ai/desktop && npm install && npm start`
- Build installers: `npm run dist:win` / `dist:mac` / `dist:linux`
- Publish a release: push a tag such as `xeroyo-v2.0.0`

See [SECURITY.md](SECURITY.md) for how Xeroyo protects you.
