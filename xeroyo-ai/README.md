# Xeroyo AI 3.1.2

This update is based on the existing Darkblood- project. The shared interface and AI features live in app. Windows uses desktop, iPhone and iPad use ios-app, and shared accounts use server. Nothing was published to GitHub. The downloads are unsigned test builds.

## Before installing

Extract the downloaded ZIP once. Before updating, open **Account → Export encrypted backup** on the device with your existing chats. Keep the file, original username and password safe. Keep the old installation until the history has been checked on the new one.

- **Windows 10 or 11 x64**. Close Xeroyo and run Xeroyo-AI-3.1.2-Windows-x64-Setup.exe. The installer adds a desktop shortcut and a Start menu item for your user. No developer tools are required to run the installed app. Windows may flag an unsigned installer.
- **iPhone or iPad**. Use Xeroyo-AI-3.1.2-iOS-unsigned.ipa with Sideloadly on your PC and your authorized signing setup. The native shell is arm64, minimum iOS 16. Build 312 uses ai.xeroyo.app before signing. Changes to the signing identity or bundle identifier may create a separate data container. Some native splash or icon artwork can come from the older compiled asset catalog.
- **Source**. The root CHECKSUMS.txt lists SHA-256 hashes for the unpacked Windows and iOS installers.

## Accounts and backups

**The installers start in device mode.** Use the original username and password once on the original installation after upgrading. If the profile has a unique email, you can then sign in with it on that device. An email address alone cannot unlock a local profile.

**Stay signed in on this trusted device** is checked by default in the installed apps. Anyone who can open the app on the unlocked device can read the chats. Clear the checkbox on a shared device. Sign out from Account to clear the saved sign-in. The device stores a non-exportable local key or an encrypted server session token with its key in browser storage. It does not store your plaintext password. A reset, account server expiry or clearing app storage can require you to sign in again.

**Device recovery** requires preparation. Open **Account → Set up recovery key**, confirm your current password, save the key separately and confirm. Use **Forgot password?** on this device with the key. Set up another key after changing or resetting the password. Old backups require the password used when they were created. Without a key or a backup you can open, this update cannot recover a forgotten password from an older installation.

**Moving a device profile**. Choose **Account → Transfer to another device** and save or share the encrypted backup privately. For a small profile you can also copy its encrypted text. On the PC use **Import backup** or **Paste backup** and enter the password used to make that backup. A same-name profile cannot be overwritten. The two copies change independently. A later password change applies only to that copy.

**Shared sign-in and emailed codes require hosting.** Deploy the service with the instructions in server/README.md and keep the private mail credentials there. Use **Connect account server** on both clients with the same trusted HTTPS address. If necessary, switch to Create account and verify your email. Use the same username or email and password on the next device. You can change the email, username, recovery preference or password in Account. If you already have a local backup, open Account in the verified profile and select **Import chats from a backup**. The sync service checks for changes every second when foreground clients are idle. The actual delay depends on the connection and pending operations.

## Using the app

- **Local chat and code** use downloadable models. There is no subscription, payment flow or per-message quota in Xeroyo. The compact CPU models for conversation and coding download separately, approximately 491 MB each on first use. Use Wi-Fi. A saved compact model can reopen on the same installation even after sign-out. Downloads save progress in 8 MiB blocks and can resume if the host accepts byte-range requests. If the app closes, reopen it and retry the request. Model files are separate from account backups. The compact model prioritizes compatibility. Complex tasks can exceed its ability. In Settings choose larger models for compatible GPUs. A download can recur if the device clears its cache. Some devices cannot load larger models or local vision.
- **Code** accepts source files, highlights replies and offers Save project ZIP for fenced code. The ZIP includes a guide and files with standard names. Review imports, dependencies, file names and safety before running anything. **Run** or **Preview** on an HTML block opens the page and runs its JavaScript. HTML, CSS and JavaScript in separate blocks of one answer are combined. The page runs in an isolated frame with no network, no pop-ups and no access to your chats or files, so libraries and pictures from other sites do not load. Saved data such as a high score lasts until the preview closes. In a browser, Run needs a connection to the site that hosts the app. The Windows and iPhone apps can run pages offline. The assistant can explain build steps but cannot run a Windows or iOS compiler inside chat. Plain calculations such as 12.5% of 800 work offline without a model download.
- **Search** automatically looks up public questions and reads up to three public HTTPS links. Desktop search uses Electron’s main process. Mobile search uses Jina Reader and FreeSerp. Other sources include DuckDuckGo, Wikipedia, Hacker News and Stack Overflow. Keywords or public links can leave your device. Avoid entering confidential information. Some pages block access. Inspect the source links, especially for time-sensitive information. A fallback answer is labeled when a search fails.
- **Images** use an external service by default. Pollinations receives prompts and can rate-limit or watermark pictures. A configured Stable Diffusion WebUI server is an alternative. **Make a clip** creates a silent slideshow from up to six photos or saved images, with an optional caption. The device must support canvas recording and a compatible MP4 or WebM encoder. Speech and sharing depend on platform support and permissions.
- **Optional connections** include an Ollama server or an OpenAI-compatible online service. Online services receive the messages and attachments sent to them and can charge fees or enforce limits. Leave Local selected to avoid a paid model service. Online API keys stay in memory for the session. Device localhost means the current device.
- **Updates** check public GitHub releases. Installation is manual. The app cannot update the phone or PC operating system.

## Development and testing

Start in xeroyo-ai. Use Node.js 24 and Python 3.10 or newer. The tests run locally. The supplemental browser tests write examples into test-output.

```sh
npm ci --prefix server --ignore-scripts
npm test --prefix server
node tests/core.mjs
node tests/reasoning.mjs
python -m pip install playwright
python -m playwright install chromium
python tests/interface.py
npm install --no-save --no-package-lock playwright
python tests/run-browser-tests.py
python tests/recovery.py
node tests/extended.cjs
node tests/regressions.cjs
node tests/preview.cjs
# Optional local inference test with the pinned 491400032-byte Qwen chat GGUF
XEROYO_GGUF=/path/to/chat.gguf node tests/restart.cjs
```

Set XEROYO_CHROME if you already have a compatible Chromium executable. Leave ports 8712, 8755, 8756, 8757, 8758 and 8787 free. The interface suite uses mocked providers. The two-client test uses a real local account server, test mail transport and a stubbed reply. Device tests do not send mail.

To build a fresh shell with the original tools, run npm ci then npm run dist inside desktop on Windows, or npm ci then npm run sync inside ios-app on a Mac with Xcode. The included .github/workflows/xeroyo-apps.yml defines native build and packaging steps. Keep .github at the repository root. Review workflows before running them. The manual web workflow publishes the app folder only.

The supplied downloads used an official Electron 45.8.2 Windows x64 runtime and the original unsigned Capacitor iOS application from GitHub Actions run 50708516452. To reproduce that packaging method, run these commands from an empty directory with Python 3.10+ and NSIS 3.11. Both input archives must match the hashes checked by pack.py.

```sh
python /path/to/xeroyo-ai/packaging/pack.py /path/to/electron-v45.8.2-win32-x64.zip /path/to/Xeroyo-AI-iOS.zip
makensis setup.nsi
```

See TESTS.md for the release checks and app/vendor/licenses for third-party notices. The Windows runtime includes Electron and Chromium notices.
