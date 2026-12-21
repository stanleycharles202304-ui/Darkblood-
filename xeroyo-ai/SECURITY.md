# Xeroyo security and privacy (Windows PC and iPhone/iPad)

## What leaves your device

| What | Where it goes | When |
|---|---|---|
| Your messages | **Nowhere** with the *On this device* brain | — |
| Your messages | The online service (Pollinations by default, or the one you set) | Only with the *Free online* brain |
| Your messages | Your own Ollama on your PC | Only with the *Ollama* brain |
| Picture descriptions | image.pollinations.ai | Only with the *Free online* picture maker. *On my PC* keeps them local |
| Links you paste | Windows app: straight to that website. iPhone/iPad and web: through the free r.jina.ai reader | Only if **Read links I paste** is on |
| AI model files | Downloaded from huggingface.co and raw.githubusercontent.com | Once per model, then cached |
| Voice typing | Your device's speech service (Apple on iPhone/iPad) | Only while the mic is on |

There are no accounts, analytics, ads or trackers. Chats and settings are kept only on your device, in the app's
local storage. An API key you enter for an online service is stored on your device and sent only to that service.

## Protections in both versions
- **Strict Content Security Policy:** the app runs only its own bundled code. There are no remote scripts and no CDNs; all libraries are in `app/vendor/`.
- **AI answers can't run code in the app:** Markdown is rendered by *marked*, then cleaned by *DOMPurify*.
- **Design previews are sandboxed:** HTML that the AI writes runs in a sandboxed frame with no access to the app, its storage or your chats. This was verified in testing.
- **Links open safely** in your browser, with no referrer sent.
- **Pictures you attach** are shrunk on your device and sent only to the brain you chose.

## Windows app
- Electron with `contextIsolation`, `sandbox` and no `nodeIntegration`: the page has **no access to your files or programs**. This was verified in testing.
- Exactly one function is exposed to the page, `fetchPage(url)`. It accepts http/https links only (no `file://`), stops after 20 seconds and reads at most 3 MB.
- The app is served from a private `app://` scheme that can't read files outside the app folder.
- The window can't be navigated to other sites, and outside links open in your normal browser.
- Permissions: only the microphone (voice typing) and the clipboard are allowed; everything else is denied.
- `npm audit --omit=dev`: **0 vulnerabilities** in what ships. The warnings that plain `npm audit` shows are in build tools only and are not part of the app.
- **Not code-signed** (signing needs a paid certificate), so SmartScreen warns the first time. Only download it from this repository's Releases or Actions.

## iPhone / iPad app
- A native iOS app (Capacitor) that runs inside Apple's app sandbox. It can't see your other apps, contacts, messages or files.
- It asks permission before using the **microphone** (voice typing), **camera** (taking a photo to attach) or **Photos** (choosing or saving a picture), and only when you use that feature.
- There are no extra native plugins: the app is the same web code with the same CSP, sanitizing and sandboxed previews.
- Installed by sideloading with **your own Apple ID** (Sideloadly or AltStore). Apple signs it to your account; nobody else's certificate is involved.
- The web version (Add to Home Screen) runs inside Safari's sandbox with the same protections.

## What Xeroyo will not do
Xeroyo is not "jailbroken" and has no hidden unrestricted mode. The AI models keep their normal safety behavior,
and the online services apply their own content rules.

## Reporting a problem
Open an issue in this repository. Don't post passwords, API keys or personal data in it.
