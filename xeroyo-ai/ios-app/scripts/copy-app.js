// Copies the web app (../app) into www/ so it ships inside the iPhone/iPad app.
const fs = require("node:fs");
const path = require("node:path");
const src = path.join(__dirname, "..", "..", "app");
const dest = path.join(__dirname, "..", "www");
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true, filter: (p) => !p.endsWith("sw.js") });
console.log("Copied web app to", dest);
