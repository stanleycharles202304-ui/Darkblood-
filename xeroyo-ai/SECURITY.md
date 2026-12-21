# Xeroyo security and privacy

## What leaves your device

| What | Where it goes | When |
|---|---|---|
| AI model files (download only) | huggingface.co and raw.githubusercontent.com | Once per model, then cached on your device |
| Links you paste (web app) | r.jina.ai, a free page reader | Only if **Read links I paste** is on (Settings) |
| Links you paste (desktop app) | Straight to that website | Only if **Read links I paste** is on |
| Your messages | **Nowhere.** The in-browser brain runs on your device | — |
| Your messages (Ollama mode) | Your own Ollama server (normally the same computer) | When you chat |
| Voice typing | Your browser's speech service (Chrome sends audio to Google; Safari uses Apple) | Only while the mic button is on |

There are no accounts, analytics, ads or trackers. Chats and settings are kept in your browser's local storage
on your device. Deleting a chat removes it, and clearing the site's data removes everything.

## Protections in the app (web, iPhone and PC)
- **Strict Content Security Policy:** scripts can only come from the app itself. There are no remote scripts or CDNs, and all libraries are bundled in `app/vendor/`.
- **AI answers are sanitized:** Markdown is rendered with *marked*, then cleaned by *DOMPurify*. AI text cannot run scripts in the app.
- **Design previews are sandboxed:** HTML that the AI writes runs in a sandboxed iframe with no access to the app, its storage or your chats.
- **Links open safely,** in a new tab with `noopener noreferrer`, and the app sends no referrer.
- **Pictures stay local:** they are shrunk on your device and only given to the local model.

## Extra protections in the desktop app (Windows, Mac, Linux)
- `contextIsolation: true`, `sandbox: true` and `nodeIntegration: false`: the page has **no Node.js access** and cannot touch your files or run programs. This was verified in testing.
- Only one function is exposed to the page, `fetchPage(url)`. It accepts **http/https links only** (no `file://`), stops after 20 seconds and reads at most 3 MB.
- The app is served from a private `app://` scheme that cannot reach files outside the app folder.
- The window cannot be navigated to other sites. Outside links open in your normal browser.
- Permissions: only the **microphone** (for voice typing) and the clipboard may be requested. Everything else is denied.
- Single-instance lock.
- Dependencies: `npm audit --omit=dev` reports **0 vulnerabilities** in what ships. The warnings `npm audit` shows are in build tools only (electron-builder), and those are not inside the app.

## The iPhone version
The iPhone/iPad version is the web app installed from Safari to the home screen. It runs inside Safari's
sandbox with the same CSP, sanitizing and sandboxed previews described above. It cannot see your other apps,
photos (except ones you pick), contacts or files.

## Known limits
- The desktop installers are **not code-signed** yet, so Windows SmartScreen and macOS Gatekeeper warn the first time. Signing needs a paid certificate (Windows) or an Apple Developer account (Mac).
- Ollama mode talks to `http://localhost:11434` without encryption. That is fine on the same computer; don't expose Ollama to the internet.
- Small AI models can be wrong. Review code before you run it.

## Reporting a problem
Open an issue in this repository. Don't post secrets or personal data in it.
