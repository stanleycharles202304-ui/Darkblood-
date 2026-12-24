# Xeroyo AI 4.0.0 verification

All services are stubbed in the automated checks. Live answers from the real services were checked by hand during development.

## The AI

`tests/smart.cjs` drives the app with stubbed services: a new account chats at once; a busy, broken or silent service is replaced within seconds; a dropped answer is continued; the AI searches, reads pages, cites them and shows its steps; private details are not searched; pictures are checked and repainted when something is missing; attached pictures only go to models that can see; generated pages are run and repaired; two open windows keep each other's messages. `tests/reasoning.mjs` checks which messages are answered directly, treated as code or looked up.

`tests/feature-care.cjs` checks more than 100 messages that mean danger to a life and more than 140 harmless ones that sound like it, in six languages, and every wording for every country. `tests/feature-brain.cjs` covers the answer to danger without internet, memory, deep think, deep research, very long texts, code in many parts, and playing generated pages.

## Voice calls

`tests/call.cjs` uses artificial sound, a stubbed voice and stubbed recognition. It covers a full turn from the real capture path, speaking while the answer is still arriving, interrupting, mute, noise, a denied microphone, lost connections, signing out, Apple's recognizer and four screen sizes.

## Account and interface checks

| Test | Observed result |
|---|---|
| Upgrade | A 3.1.1 profile with a saved chat opened in a later version on the same origin. Changing the password preserved the remembered sign-in. The old password failed after logout and the new password opened the chat by email. |
| Local recovery and transfer | Wrong and used recovery keys failed. The valid key preserved chat history. Export, text transfer and import in a separate browser profile passed. |
| Shared accounts | Two independent clients restored their sessions, synchronized a rename, chat, reply and deletion. One chat arrived in 1025 ms on the local test server. Reset revoked the other session. This used a private test mailbox and a simulated chat provider. |
| Account service | Seven automated tests passed. An unavailable mail sender returned an error without sending a message. No external mail was sent. |
| Interface | 37 interface checks and 25 additional checks passed, including short mobile layouts, attachments, retry, backup and sync conflicts. The simulated phone accepted three periods with a 440 × 484 viewport. |
| Other | Platform versions, the offline file list, streaming and 26 arithmetic cases passed. The clip editor produced a silent 900 × 900 MP4 in Chromium. External provider responses in interface tests were simulated. |

## Fixes after the first 3.1.2 source release

`tests/feature-accounts.cjs` runs the app against a real account server on this computer: nothing readable is left for the next person, answers cut off by closing can be asked for again, two windows and two devices combine chats, settings and feature data, offline use and later sync, a password changed elsewhere, accounts over 6 MB, a chat over the limit, a restored server, forgotten passwords, two-step sign-in, several people on one device, profiles of version 3.2.0, a 45 MB history, a slow connection that loses answers, the data of every feature, notifications after signing out, the update check, hostile Markdown and hostile saved data on every screen.

`tests/regressions.cjs` covers bugs that the earlier suites missed. Each check fails on the original source and passes now: the unsubscribe button in a real browser, provider replies longer than two minutes, a picture request during a sync, and voice typing while sending. Link punctuation and division by zero are covered in `tests/reasoning.mjs`. `tests/recovery.py` now waits for the copied text instead of reading it too early.

## Running generated pages

`tests/preview.cjs` runs pages in the preview: a canvas game with the keyboard, a calculator, separate HTML, CSS and JavaScript blocks, errors and touch. Hostile pages then try to read the app page, its storage and the desktop bridge, send data over 19 kinds of request, WebRTC, forms, links and navigation, and open windows. The request, navigation and WebRTC attempts first run on a normal page to show that they work there.

The Windows shell was checked with the same kind of page in Electron 45.8.2 on Linux. It sent no request, WebRTC packet or name lookup.

Known limits: in the browser version, a frame or navigation that is blocked can still make the browser look up the host name and open one empty connection first, so a hostile page could leak a few characters that way. An endless loop in a page can freeze the app on an iPhone, where the frame may share a process with it. The preview has not been tried on a real iPhone.

## Packaging

The Windows setup archive was extracted and checked against the staged files. The app code was smoke tested under headless Linux Electron with a test-only override for the single-instance lock. The iOS archive uses the original arm64 executable and compiled asset catalog. The packaging script checks archive integrity, executable permissions and the bundled web files. These packages are unsigned.

## Outstanding real-device checks

Test Windows installation, Sideloadly signing, physical iPhone memory and keyboard behavior, microphone access, voice calls with real voices and loudspeakers, and the limits of the free AI services on a home connection. The shared server has no hosted address in the builds. Real email delivery and public synchronization remain unverified. No user credentials are included in the release.

`node tests/feature-files.cjs` checks attachments, videos, sound, links, picture edits, screen help and meeting notes with the sample files in tests/files. Services are stubbed.
