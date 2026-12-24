# Xeroyo shared accounts · 4.0.1

This is the service for the Windows and iOS apps. The supplied builds have no public service configured. A device profile has no online password reset. Connect both apps to the same trusted HTTPS service before creating a shared account.

## Check locally

Use Node.js 24. Run the following commands in the server folder. The tests use a temporary database and a private in-memory mailbox. No real email is sent.

```sh
npm ci --omit=dev --ignore-scripts
npm test
```

## Hosting

Use a single long-running instance, a persistent writable directory for SQLite and its journal, an HTTPS reverse proxy and outbound access to Gmail SMTP over TLS on port 465. Do not expose the unencrypted Node port directly. The Dockerfile binds to port 8080 internally. Mount a persistent volume at /data writable by the node user. The non-container default binds to 127.0.0.1. Configure a proxy body limit of at least 37 MiB and let one upload take up to 10 minutes, because a big chat needs that on a slow connection. The service does not provision hosting or a domain.

Configure the following on the host. Leave credentials out of source control, Docker build arguments, mobile apps, browser scripts, logs and chat.

| Environment variable | Value |
|---|---|
| PUBLIC_URL | The public HTTPS origin of this service without a path |
| XEROYO_KEY | A persistent, private 64-character hexadecimal secret from 32 random bytes |
| MAIL_USER | A dedicated, authorized Gmail sender address |
| MAIL_APP_PASSWORD | A new Google app password for this sender, stored as a server secret |
| XEROYO_QUOTA_MB | Optional. Storage for each account, 200 MB if unset |
| XEROYO_DB | Absolute SQLite file path on persistent storage. Docker uses /data/xeroyo.db |
| TRUST_EDGE | Leave unset unless only the trusted proxy can reach Node and it overwrites X-Real-IP with the real client IP |

Generate the key once inside a private admin environment with `openssl rand -hex 32`. Back up the key separately from the database. Losing it makes stored chats unreadable. Use a SQLite-aware backup mechanism. Run `npm start` with these variables set or build the container from this directory. Container deployment with exported secret variables on the server can use the following commands.

```sh
docker build -t xeroyo-sync:4.0.1 .
docker run -d --name xeroyo-sync --restart unless-stopped -p 127.0.0.1:8080:8080 \
  --mount source=xeroyo-data,target=/data -e PUBLIC_URL -e XEROYO_KEY \
  -e MAIL_USER -e MAIL_APP_PASSWORD xeroyo-sync:4.0.1
curl --fail -H 'Content-Type: application/json' --data '{}' "$PUBLIC_URL/health"
```

A successful health check reports the service name and mail configuration. Check actual delivery using a mailbox you control. The service cannot guarantee inbox placement. Native origins are app://xeroyo and capacitor://localhost. A browser app can use the same HTTPS origin with the proxy routing API requests to Node. Serve only the app folder as static files. Do not expose the server directory, request bodies, bearer tokens or unsubscribe URLs in logs.

## A small free host

`setup.mjs` and `start.mjs` run the server on a host without Docker and with about 256 MB of memory. They were written for alwaysdata and have not been run there yet. Its free plan is for personal use only, so move to another host before you offer Xeroyo to many people or earn money with it.

1. In the host's terminal, get the `server` folder and install the mail package with `npm ci --omit=dev --ignore-scripts`. Node.js 24 is recommended.
2. Run `node setup.mjs`. It asks for the web address, the Gmail address and its app password, checks them with Gmail, and saves them with a new key in `~/xeroyo-data`, readable only by you. Running it again keeps the key.
3. Create a Node.js site whose command is `node` followed by the full path of `start.mjs`.

With `XEROYO_SMALL=1`, which `start.mjs` sets, password checks wait for each other, one big upload runs at a time, and one chat can be about 7 MB instead of 18 MB. `start.mjs` also sets `TRUST_EDGE=1`, because the host's proxy puts the visitor's address in X-Real-IP.

## Connect and test

1. Choose **Connect account server** on both sign-in screens. Enter the same verified HTTPS URL. A future build can put only the public origin in app/connection.js.
2. Sign up with an email, username and password of at least 12 characters. Enter the eight digits received by email. Sign in by email or username on the second device.
3. Check a chat, reply, profile edit and deletion in both directions. With both foreground clients idle, each checks the server every second. Generation, backgrounding, connectivity and conflicts can delay changes. Wait for Synced before closing. Concurrent changes to one chat can produce a second copy. Settings and the data of features (folders, reminders and so on) sync too, each on its own. The chosen voice stays on its device. If both devices changed the same chat, the messages of both are kept in one chat.
4. Test **Forgot password?** with the registered address. An eight-digit code expires after ten minutes. A new request replaces the previous code. An address without an account is told so ("No account has that email."). To keep that from being used to collect addresses, one network can try 10 addresses in 15 minutes and 40 a day, and after 300 attempts an hour on the whole server the answer no longer tells. A password reset signs out all sessions. The unsubscribe link requires confirmation and disables future recovery requests until enabled again in Account.

5. Turn on **Two-step sign-in** in Account with an authenticator app, then sign in again with a code and once with a backup code. If someone loses both, run `node server.mjs two-step-off <username or email>` on the server with the same environment variables, after you have made sure who is asking.
6. Stop the server, reload the app and write a message. It shows "Offline · saved on this device" and syncs when the server is back.

## Updating from 3.2.0

The first start cuts the stored accounts into single items and keeps everything. Copy the database before you update. Apps of version 3.2.0 or older are told to update (the health check now reports version 2), and everyone signs in once more.

## Operational limits

The server uses scrypt password hashes, encrypted conversation data and hashed session tokens. The operator can decrypt chats. Usernames and emails remain accessible to the server. A session ends after 30 days without use. Each device keeps an encrypted copy of the account, so that it opens without a connection. The copy is locked with the account's password and is removed on signing out, unless something in it was not sent yet. Without a connection nobody can check a code, so the password alone opens this copy, but with two-step sign-in it gives no more than what is on that device: the copy holds a session token only while the device stays signed in, and syncing starts after a new sign-in with a code. Account protection limits apply to login, code requests and guesses. There is no general chat cooldown. One chat can be up to 18 MB, one saved list 8 MB and an account 200 MB with 20,000 items. Save backups before deleting large image chats. Review privacy, access, retention, deletion, backup and abuse controls before inviting other users. This single-instance build has not been load-tested for a public service.
