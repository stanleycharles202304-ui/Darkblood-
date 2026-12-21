// Xeroyo desktop app (Windows, macOS, Linux).
// Serves the web app from a private app:// scheme and adds one extra power:
// reading any web page directly (no third-party reader needed).
const { app, BrowserWindow, protocol, net, ipcMain, shell, session, Menu } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_DIR = path.join(__dirname, "app");
const ORIGIN = "app://xeroyo";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);
// WebGPU is on by default on Windows and macOS; Linux needs this switch.
if (process.platform === "linux") app.commandLine.appendSwitch("enable-unsafe-webgpu");

if (!app.requestSingleInstanceLock()) app.quit();

function serveApp() {
  protocol.handle("app", (req) => {
    const { pathname } = new URL(req.url);
    const rel = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
    const file = path.normalize(path.join(APP_DIR, rel));
    if (!file.startsWith(APP_DIR + path.sep)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

// Read a web page for the AI. Only http(s), limited size and time.
ipcMain.handle("xeroyo:fetch-page", async (_e, url) => {
  let u;
  try { u = new URL(String(url)); } catch { return { ok: false, status: 0, body: "Bad link" }; }
  if (!["http:", "https:"].includes(u.protocol)) return { ok: false, status: 0, body: "Only http and https links can be read" };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await net.fetch(u.toString(), {
      signal: ctl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Xeroyo desktop) AppleWebKit/537.36 Chrome Safari", Accept: "text/html,text/plain,application/json;q=0.9,*/*;q=0.5" },
    });
    const type = res.headers.get("content-type") || "";
    if (!/text|json|xml|html/i.test(type)) return { ok: false, status: res.status, contentType: type, body: "Not a text page" };
    const buf = Buffer.from(await res.arrayBuffer());
    return { ok: res.ok, status: res.status, contentType: type, body: buf.subarray(0, 3_000_000).toString("utf8") };
  } catch (e) {
    return { ok: false, status: 0, body: String(e.message || e) };
  } finally { clearTimeout(timer); }
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 380, minHeight: 560,
    backgroundColor: "#0a0509",
    title: "Xeroyo AI",
    icon: path.join(APP_DIR, "icons", "icon-512.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
    },
  });
  // Links open in the normal browser; the app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(ORIGIN)) e.preventDefault(); });
  win.loadURL(ORIGIN + "/index.html");
}

app.whenReady().then(() => {
  serveApp();
  // Only the microphone (voice typing) and clipboard may be requested.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const fromApp = (details.requestingUrl || wc.getURL()).startsWith(ORIGIN);
    cb(fromApp && ["media", "clipboard-sanitized-write", "clipboard-read"].includes(permission));
  });
  if (process.platform === "darwin") {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]));
  } else Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
