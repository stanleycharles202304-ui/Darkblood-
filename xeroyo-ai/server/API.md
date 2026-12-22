# Xeroyo server API (contract)

One server for every device: Windows app, iPhone/iPad app and the web app.
Same accounts, same chats, live updates within about a second.

- Base URL: the server origin, e.g. `https://xeroyo.example.com`.
- JSON in and out. Errors: HTTP 4xx/5xx with `{ "error": "Human sentence." }`.
- Auth: `Authorization: Bearer <token>`. Tokens are random 32-byte values;
  the server stores only their SHA-256. No cookies, so CORS is `*`.
- Every request may send `X-Client-Id: <random id per app install>` so live
  events can skip the device that made the change.
- CORS: `Access-Control-Allow-Origin: *`, allow headers
  `Authorization, Content-Type, X-Client-Id`, methods
  `GET, POST, PUT, PATCH, DELETE, OPTIONS`. Origins seen in practice:
  `app://xeroyo` (Windows), `capacitor://localhost` (iOS), `https://…` (web).

## Objects

```jsonc
// user
{ "id": "u_…", "username": "alex", "email": "alex@example.com",
  "emailsOn": true, "createdAt": 1766300000000 }
```

Rules:
- username: 3–24 chars, letters, digits, `_` and `.`; unique, case-insensitive.
- email: required, valid shape, unique, case-insensitive, stored lowercased.
- password: 8–200 chars. Hashed with scrypt (N=16384, r=8, p=1, 64-byte key,
  16-byte salt), compared in constant time.

## Health

`GET /api/health` → `{ ok: true, name: "xeroyo", version, email: <bool, email sending configured>, ai: <bool, server AI key configured> }`

## Accounts

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `POST /api/auth/register` | `{ username, email, password }` | `201 { token, user }` | 400 bad input · 409 `"That username is taken."` / `"That email already has an account."` |
| `POST /api/auth/login` | `{ login, password }` (login = username **or** email) | `{ token, user }` | 401 `"Wrong username/email or password."` |
| `POST /api/auth/logout` | – | `{ ok: true }` | |
| `POST /api/auth/forgot` | `{ email }` | `{ ok: true, sentTo: "al***@example.com" }` – never returns the code | 404 `"Sorry, no account has that email on it."` · 403 emails turned off for that address · 503 email not set up · 429 too many codes (max 6 per email per hour, no wait between presses) |
| `POST /api/auth/verify-code` | `{ email, code }` | `{ ok: true }` | 400 `"That code is wrong or expired."` |
| `POST /api/auth/reset` | `{ email, code, password }` | `{ token, user }` (all other sessions signed out) | 400 |
| `GET /api/me` | – | `{ user }` | 401 |
| `PATCH /api/me` | `{ username?, email?, currentPassword }` (currentPassword required for both) | `{ user }` | 400/401/409 |
| `POST /api/me/password` | `{ currentPassword, newPassword }` | `{ ok: true }` (other sessions signed out, this one kept) | 400/401 |
| `PATCH /api/me/emails` | `{ on: bool }` | `{ user }` | |
| `DELETE /api/me` | `{ password }` | `{ ok: true }` | 401 |

Reset codes: 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (crypto
random), valid 15 minutes, 5 wrong tries kills the code, asking for a new
code replaces the old one, only the SHA-256 is stored. Wrong password tries:
after 10 failures in 15 minutes for one account the login answers 429 for
the rest of those 15 minutes.

## Sync

Chats are stored whole (the app's chat object as JSON, pictures included as
data URLs). Last write wins per chat using the client's `updatedAt` (ms).

| Method & path | Body | Success |
|---|---|---|
| `GET /api/sync?since=<ms>` | – | `{ now, chats: [ { id, updatedAt, deleted, chat } ], prefs: { prefs, updatedAt } \| null }` – chats changed after `since` (0 = all, tombstones included; `chat` is null for deleted) |
| `PUT /api/chats/:id` | `{ chat, updatedAt }` | `{ ok: true, updatedAt }` · `409 { error, chat, updatedAt }` when the server copy is newer · 413 over 12 MB |
| `DELETE /api/chats/:id` | `{ updatedAt }` | `{ ok: true }` (keeps a tombstone) |
| `PUT /api/prefs` | `{ prefs, updatedAt }` | `{ ok: true }` |

Chat ids: 1–64 chars `[A-Za-z0-9_-]`.

## Live events

`GET /api/events?token=<token>&client=<clientId>` – Server-Sent Events
(`text/event-stream`; token in the query because EventSource cannot send
headers; the `Authorization` header also works). A `: ping` comment every
20 s. Events (JSON data):

- `event: hello` `{ now }`
- `event: chat` `{ id, updatedAt, deleted, from }` → client fetches `GET /api/sync?since=…`
- `event: prefs` `{ updatedAt, from }`
- `event: user` `{ user, from }` – username/email/emails setting changed
- `event: logout` `{}` – this session was signed out (password changed, account deleted)

## AI (server brain)

Lets every device use the same AI with no per-device limits. Works for
signed-in users (Bearer token); also without a token when `AI_PUBLIC=1`.

- `POST /api/ai/chat` – body is an OpenAI chat-completions request
  (`messages`, optional `model`, `stream`, `temperature`). Streams back
  OpenAI-style SSE (`data: {choices:[{delta:{content}}]}` … `data: [DONE]`).
  Images in messages use OpenAI `image_url` parts.
- `POST /api/ai/image` – `{ prompt, width, height, seed }` → `image/jpeg`
  (or png) bytes.
- `GET /api/search?q=` → `{ results:[{title,url,snippet}], pages:[{url,title,text}] }`
  (`q` 1–500 characters, else 400; same sign-in rule as the AI routes;
  503 when the server has no search set up).

## Email

`GET /unsubscribe?u=<userId>&t=<hmac>` – page with "Stop all Xeroyo emails"
and "Turn emails back on" buttons. `POST /unsubscribe?u=&t=` – RFC 8058
one-click unsubscribe (also used by the page). The reset email carries
`List-Unsubscribe: <https://…/unsubscribe?u=…&t=…>, <mailto:…?subject=unsubscribe>`
and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.

## Server settings (environment variables)

| Variable | Meaning |
|---|---|
| `PORT` | listen port (default 8787) |
| `PUBLIC_URL` | public https address, used in email links |
| `DATA_DIR` | folder for the SQLite database (default `./data`) |
| `DATABASE_URL` | optional Postgres URL; when set it is used instead of SQLite |
| `SECRET` | long random string for signing unsubscribe links (generated and saved in DATA_DIR if missing) |
| `SMTP_USER`, `SMTP_PASS` | Gmail address and Google app password (or any SMTP login) |
| `SMTP_HOST`, `SMTP_PORT` | default `smtp.gmail.com`, `465` |
| `MAIL_FROM_NAME` | default `Xeroyo AI` |
| `BREVO_API_KEY` / `RESEND_API_KEY` | send email over HTTPS instead of SMTP (for hosts that block SMTP) |
| `EMAIL_PREVIEW_DIR` | write emails as .html/.eml files there instead of sending (testing) |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | OpenAI-compatible provider for `/api/ai/chat` |
| `AI_VISION_MODEL` | model used when a message has pictures |
| `POLLINATIONS_KEY` | key for Pollinations text/images |
| `AI_PUBLIC` | `1` lets people use the server AI without signing in |
