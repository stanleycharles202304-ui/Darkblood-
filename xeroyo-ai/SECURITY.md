# Xeroyo security and privacy (Windows PC and iPhone/iPad)

Version 3.0: accounts on every device, live sync, email reset codes, Xeroyo Cloud brain, automatic web search.

## What leaves your device

| What | Where it goes | When |
|---|---|---|
| Your account (username, email, password) | Your Xeroyo server, over HTTPS. The password is stored only as a scrypt hash | When you sign up, sign in or change it |
| Your chats (with pictures) | Your Xeroyo server, so they appear on your other devices | Only while signed in |
| Your messages | Your Xeroyo server's AI provider (*Xeroyo Cloud* brain) | Default when a server is set |
| Your messages | **Nowhere** with the *On device* brain | — |
| Your messages | Free online services (Pollinations, LLM7), tried in turn | *Free online* brain, or as Cloud fallback unless the server sets `AI_ANON_FALLBACK=0` |
| Your messages | Your own Ollama on your PC | Only with the *Ollama* brain |
| Search words from your question | The server's search (DuckDuckGo, Wikipedia, or Brave/Tavily if set); without a server, Wikipedia | Automatically, when a question needs fresh facts |
| Links you paste | The website itself (server or Windows app), or the r.jina.ai reader | Automatically |
| Picture descriptions | Xeroyo Cloud, then Pollinations | When you make a picture |
| AI model files | huggingface.co, raw.githubusercontent.com | Once per model (*On device* brain) |
| Voice typing | Your device's speech service (Apple on iPhone/iPad) | Only while the mic is on |

No analytics, ads or trackers. Signed out, chats stay only on the device.

## Accounts and the server
- **Passwords:** scrypt (N=16384, r=8, p=1, 64-byte key, random salt), compared in constant time. Never stored or logged in plain text.
- **Sessions:** random 32-byte tokens; the server keeps only their SHA-256. Signing out ends the session; changing or resetting the password signs out every other device instantly.
- **Wrong passwords:** after 10 failures in 15 minutes an account is locked for the rest of those 15 minutes (stops password guessing). Normal chatting and syncing have **no limits or cooldowns**.
- **Forgot password:** an 8-character code (cryptographically random) is sent **only by email**, never shown in the app or any server reply. It works for 15 minutes, dies after 5 wrong tries, and a new code replaces the old one. At most 6 codes per email per hour so nobody can flood an inbox.
  - The app tells you when no account uses an email ("Sorry, no account has that email on it."), as the owner asked. This also lets someone check whether an email has an account.
- **Email:** sent from the server's own Gmail (app password) or Brevo/Resend. The email has a one-click **Unsubscribe** (standard `List-Unsubscribe` headers); turning emails off also stops reset codes until you turn them back on in Settings.
- **Secrets stay on the server:** the Gmail app password, AI keys and signing secret are set as server environment variables. None of them are in the apps or in this repository.
- **Live sync:** each change is pushed to your other devices over an HTTPS event stream in about a second. Users can only ever read their own chats (checked in tests).
- **Web search safety:** the server refuses to open private or local network addresses (checked after DNS lookup), limits page size and time.
- **Tested:** 62 automated server tests (accounts, codes, sync, live events, unsubscribe, AI fallback, search safety), plus browser tests with an iPhone and a PC signed in at the same time.
- **Use HTTPS** for the server address. Plain http only works for `localhost`.

## Protections in both apps
- **Strict Content Security Policy:** only the app's own bundled code runs. No remote scripts or CDNs.
- **AI answers can't run code in the app:** Markdown is rendered by *marked*, then cleaned by *DOMPurify*.
- **Design previews are sandboxed:** HTML the AI writes runs in a sandboxed frame with no access to the app, its storage, your account or your chats.
- **Your sign-in token** is kept in the app's private storage on the device and sent only to your Xeroyo server.
- **Links open safely** in your browser, with no referrer sent.

## Windows app
- Electron with `contextIsolation`, `sandbox` and no `nodeIntegration`: the page has **no access to your files or programs**.
- One function is exposed to the page, `fetchPage(url)`: http/https only (no `file://`), 20-second limit, 3 MB limit.
- Served from a private `app://` scheme; the window can't be navigated to other sites; outside links open in your browser.
- Permissions: only microphone and clipboard.
- **Not code-signed** (needs a paid certificate), so SmartScreen warns the first time: More info → Run anyway. Only run copies from this project's own builds.

## iPhone / iPad app
- Native iOS app (Capacitor) inside Apple's app sandbox. It can't see your other apps, contacts, messages or files.
- Asks before using the **microphone**, **camera** or **Photos**, and only when you use that feature.
- No extra native plugins: the same web code with the same CSP, sanitizing and sandboxed previews.
- Installed by sideloading with **your own Apple ID** (Sideloadly or AltStore).

## What Xeroyo will not do
Xeroyo is not "jailbroken" and has no hidden unrestricted mode. The AI keeps its normal safety behavior, and online
services apply their own content rules.

## Reporting a problem
Open an issue in this repository. Never post passwords, app passwords, API keys or personal data in it.
