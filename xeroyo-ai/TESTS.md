# Xeroyo AI 3.1.2 verification

## Download and sign-in

The browser restart test used a persistent Chromium profile at 440 × 956, an iPhone user agent and the compatibility WebAssembly engine. A loopback server served the pinned Qwen chat model. No cloud AI answered these questions.

1. The first request was cut short after 9 MiB. Xeroyo retained one complete 8 MiB block.
2. The browser process closed and relaunched with the same profile. Sign-in was restored. A range request started at byte 8388608. The complete file was 491400032 bytes.
3. The model answered a question about grass. The browser closed and relaunched again. Xeroyo restored the sign-in and answered a different question about a banana without a third model request.
4. Explicit sign-out survived a further restart. The model stayed available on that device.
5. A separate test loaded a chat checkpoint stored as one IndexedDB blob using the 3.1.1 format. The new app recognized it while correctly reporting the separate coding model as absent.

The test host supports partial downloads. Another host may return a complete file on resume. The app checks the compact model's expected length and GGUF header. There is no guarantee that the OS will retain local data when storage is cleared or the app is deleted.

## Account and interface checks

| Test | Observed result |
|---|---|
| Upgrade | A 3.1.1 profile with a saved chat opened in 3.1.2 on the same origin. Changing the password preserved the remembered sign-in. The old password failed after logout and the new password opened the chat by email. |
| Local recovery and transfer | Wrong and used recovery keys failed. The valid key preserved chat history. Export, text transfer and import in a separate browser profile passed. |
| Shared accounts | Two independent clients restored their sessions, synchronized a rename, chat, reply and deletion. One chat arrived in 1025 ms on the local test server. Reset revoked the other session. This used a private test mailbox and a simulated chat provider. |
| Account service | Seven automated tests passed. An unavailable mail sender returned an error without sending a message. No external mail was sent. |
| Interface | 41 interface checks and 27 additional checks passed, including short mobile layouts, attachments, retry, backup and sync conflicts. The simulated phone accepted three periods with a 440 × 484 viewport. |
| Other | Platform versions, model definitions, streaming and 24 arithmetic cases passed. The clip editor produced a silent 900 × 900 MP4 in Chromium. External provider responses in interface tests were simulated. |

## Fixes after the first 3.1.2 source release

`tests/regressions.cjs` covers bugs that the earlier suites missed. Each check fails on the original source and passes now: the unsubscribe button in a real browser, provider replies longer than two minutes, text too long for the compact iPhone model, a picture request during a sync, and voice typing while sending. Link punctuation and division by zero are covered in `tests/reasoning.mjs`. `tests/recovery.py` now waits for the copied text instead of reading it too early.

## Running generated pages

`tests/preview.cjs` runs pages in the preview: a canvas game with the keyboard, a calculator, separate HTML, CSS and JavaScript blocks, errors and touch. Hostile pages then try to read the app page, its storage and the desktop bridge, send data over 19 kinds of request, WebRTC, forms, links and navigation, and open windows. The request, navigation and WebRTC attempts first run on a normal page to show that they work there.

The Windows shell was checked with the same kind of page in Electron 45.8.2 on Linux. It sent no request, WebRTC packet or name lookup.

Known limits: in the browser version, a frame or navigation that is blocked can still make the browser look up the host name first, so a hostile page could leak a few characters that way. An endless loop in a page can freeze the app on an iPhone, where the frame may share a process with it. The preview has not been tried on a real iPhone.

## Packaging

The Windows setup archive was extracted and checked against the staged files. The app code was smoke tested under headless Linux Electron with a test-only override for the single-instance lock. The iOS archive uses the original arm64 executable and compiled asset catalog. The packaging script checks archive integrity, executable permissions and the bundled web files. These packages are unsigned.

## Outstanding real-device checks

Test Windows installation, Sideloadly signing, physical iPhone memory and keyboard behavior, microphone access, GPU and vision models and the model host's current network behavior on the target device. The shared server has no hosted address in the builds. Real email delivery and public synchronization remain unverified. No user credentials are included in the release.
