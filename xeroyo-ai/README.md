# Xeroyo AI 4.0.1

This update is based on the existing Darkblood- project. The shared interface and AI features live in app. Windows uses desktop, iPhone and iPad use ios-app, and shared accounts use server. The downloads are unsigned test builds.

## New in 4.0.1

- One rule about saying no: only what could seriously hurt someone. No lectures and no list of guardrails.
- When a model only thinks for a long time, a second one steps in and the first to answer wins.
- No leftover marks under an answer. One more free model as a backup.
- The account server runs on a small free host, with a setup that asks three questions.

## New in 4.0.0

- **One Xeroyo.** No modes and no model to choose. It decides itself when to search, code, paint or think longer. Behind the one name several free models take turns, so that one that is busy doesn't stop you.
- **Deep think and Deep research**, moods and personalities, memories you can see and delete, help at once when a life is in danger.
- **Files, links, video, sound and your screen.** PDF, Office, ZIP and code files, web pages, GitHub projects, meeting notes, and a picture editor.
- **Chats.** Projects, pins, search, undo, sharing as a file, explain, translate, compare a second answer.
- **Explore.** Study, chess, trivia, reminders, daily briefing, recipes, workouts, translator, your own tools.
- **Every language**, two named voices, a new look with light and dark, loading screens and a new icon.
- **Accounts** keep working without a connection, with two-step sign-in and several people on one device.

Reminders ring while Xeroyo is open. The iPhone build has no background notifications; add a reminder to the calendar there.

## Before installing

Extract the downloaded ZIP once. Before updating, open **Account → Export encrypted backup** on the device with your existing chats. Keep the file, original username and password safe. Keep the old installation until the history has been checked on the new one.

- **Windows 10 or 11 x64**. Close Xeroyo and run Xeroyo-AI-4.0.1-Windows-x64-Setup.exe. The installer adds a desktop shortcut and a Start menu item for your user. No developer tools are required to run the installed app. Windows may flag an unsigned installer.
- **iPhone or iPad**. Use Xeroyo-AI-4.0.1-iOS-unsigned.ipa with Sideloadly on your PC and your authorized signing setup. The native shell is arm64, minimum iOS 16. Build 400 uses ai.xeroyo.app before signing. Changes to the signing identity or bundle identifier may create a separate data container. Reminders appear while the app is open; notifications when it is closed need a build of ios-app made in Xcode, because the older shell has no notification plugin. Some native splash or icon artwork can come from the older compiled asset catalog.
- **Source**. The root CHECKSUMS.txt lists SHA-256 hashes for the unpacked Windows and iOS installers.

## Accounts and backups

**The installers start in device mode.** Use the original username and password once on the original installation after upgrading. If the profile has a unique email, you can then sign in with it on that device. An email address alone cannot unlock a local profile.

**Stay signed in on this trusted device** is checked by default in the installed apps. Anyone who can open the app on the unlocked device can read the chats. Clear the checkbox on a shared device. Sign out from Account to clear the saved sign-in. The device stores a key that cannot be exported, in browser storage. It does not store your plaintext password. A reset, account server expiry or clearing app storage can require you to sign in again.

**A family on one device.** Everyone makes a profile or account of their own. **Account → Switch person** locks the current one and shows the people of this device; each opens theirs with their own password and never sees the others' chats. Two-step sign-in is not offered for device profiles: their password is what encrypts them, and a code checked on the same device would add nothing.

**Device recovery** requires preparation. Open **Account → Set up recovery key**, confirm your current password, save the key separately and confirm. Use **Forgot password?** on this device with the key. Set up another key after changing or resetting the password. Old backups require the password used when they were created. Without a key or a backup you can open, this update cannot recover a forgotten password from an older installation.

**Moving a device profile**. Choose **Account → Transfer to another device** and save or share the encrypted backup privately. For a small profile you can also copy its encrypted text. On the PC use **Import backup** or **Paste backup** and enter the password used to make that backup. A same-name profile cannot be overwritten. The two copies change independently. A later password change applies only to that copy.

**Shared sign-in and emailed codes require hosting.** Deploy the service with the instructions in server/README.md and keep the private mail credentials there. Use **Connect account server** on both clients with the same trusted HTTPS address. If necessary, switch to Create account and verify your email. Use the same username or email and password on the next device. You can change the email, username, recovery preference or password in Account. If you already have a local backup, open Account in the verified profile and select **Import chats from a backup**. Each device keeps an encrypted copy of the account, so the app opens and takes messages without a connection and syncs when the server is back. Signing out removes the copy. Chats, settings and the data of features such as folders sync one by one, and changes made in two places at once are combined. **Two-step sign-in** in Account asks for a code from an authenticator app as well, with ten backup codes. The sync service checks for changes every second when foreground clients are idle. The actual delay depends on the connection and pending operations.

## Using the app

- **Nothing to download or set up.** Create an account and type. Answers come from large AI models that Kilo Gateway offers free without a key, with OVHcloud as a backup. If one model is busy, the next is tried at once. There is no subscription or key in Xeroyo, but the free services have their own limits per internet address, require users to be 18 or over, and some of them keep messages to improve their models. Every answer needs a connection. Plain sums such as 12.5% of 800 are worked out on the device.
- **Live steps.** While Xeroyo works it shows what it is doing and for how long. Afterwards the answer says "Worked for 12s"; tap it for the steps.
- **Tools.** The AI decides by itself when to search the web, read pages, check the weather, make a picture or open a screen of the app. Web facts carry numbered links to their sources. Searches use FreeSerp, Wikipedia and Jina Reader; the Windows app reads pages directly. Messages that contain private details are not searched. Turn searching off in Settings.
- **Code.** Attach source files or ask for a program. A web page, game or tool comes as one complete file. Xeroyo runs it in a hidden isolated frame before it says that it is finished, and has the AI repair errors, up to twice. **Run** opens it: no network, no pop-ups and no access to your chats or files. High scores last until the preview closes. **Save project ZIP** exports the code. Code in other languages is not run, so test it yourself. In a browser, Run needs a connection to the site that hosts the app.
- **Pictures.** Xeroyo plans the picture, paints it with Pollinations, looks at the result and paints once more if something you asked for is missing. The free service makes about one picture every 45 seconds per connection, so Xeroyo sometimes waits with a countdown. **Make a clip** creates a silent slideshow from up to six pictures.
- **Voice calls.** Tap the sound-wave button next to the message box, then talk. Answers are spoken with the device's own voice and saved in the chat. Talk or tap the light to interrupt. On iPhone and iPad, Apple's recognizer turns speech into text. On Windows, short recordings go to Kilo and NVIDIA, who may keep them; Xeroyo asks before the first call. English works best there.
- **Settings** hold language, look, answer length, web search, your own instructions, picture shape, voice and deleting all chats. If you cannot find something, ask Xeroyo where it is.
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
node tests/smart.cjs
node tests/preview.cjs
node tests/call.cjs
```

`PART=1/3 node tests/preview.cjs` runs every third check, so preview.cjs and call.cjs can be split over several terminals. Set XEROYO_CHROME if you already have a compatible Chromium executable. Leave ports 8712, 8755, 8756, 8757, 8758, 8778 to 8787 free. The interface suite uses mocked providers. The two-client test uses a real local account server, test mail transport and a stubbed reply. Device tests do not send mail.

To build a fresh shell with the original tools, run npm ci then npm run dist inside desktop on Windows, or npm ci then npm run sync inside ios-app on a Mac with Xcode. The included .github/workflows/xeroyo-apps.yml defines native build and packaging steps. Keep .github at the repository root. Review workflows before running them. The manual web workflow publishes the app folder only.

The supplied downloads used an official Electron 45.8.2 Windows x64 runtime and the original unsigned Capacitor iOS application from GitHub Actions run 50708516452. To reproduce that packaging method, run these commands from an empty directory with Python 3.10+ and NSIS 3.11. Both input archives must match the hashes checked by pack.py.

```sh
python /path/to/xeroyo-ai/packaging/pack.py /path/to/electron-v45.8.2-win32-x64.zip /path/to/Xeroyo-AI-iOS.zip
makensis setup.nsi
```

See TESTS.md for the release checks and app/vendor/licenses for third-party notices. The Windows runtime includes Electron and Chromium notices.
