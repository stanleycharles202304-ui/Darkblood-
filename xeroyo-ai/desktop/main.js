// Xeroyo desktop app for Windows.
// Serves the web app from a private app:// scheme and adds one extra power:
// reading public HTTPS pages directly (no third-party reader needed).
const { app, BrowserWindow, protocol, ipcMain, shell, session, Menu, desktopCapturer } = require("electron");
const path = require("node:path");
const { readFile } = require("node:fs/promises");
const { readPage }=require("./reader.js");
function fromApp(value){
  try{const u=new URL(value);return u.protocol==="app:" && u.host==="xeroyo" && !u.username && !u.password;}catch{return false;}
}

// Only plain web links leave the app. A name or password in front of the host can disguise where a link goes.
function forBrowser(value){
  try{const u=new URL(value);return value.length<8192 && u.protocol==="https:" && !u.username && !u.password;}catch{return false;}
}

const APP_DIR = path.join(__dirname, "app");
const ORIGIN = "app://xeroyo";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);
app.setAppUserModelId?.("ai.xeroyo.desktop");
// Link hints in a generated page could otherwise look up host names, although its network is off.
app.commandLine.appendSwitch("blink-settings", "dnsPrefetchingEnabled=false");
// A second copy must not open a window on the same data. The first copy is focused instead.
const FIRST = app.requestSingleInstanceLock();
if (!FIRST) app.quit();

function serveApp() {
  const types={".woff2":"font/woff2",".webp":"image/webp",".jpg":"image/jpeg",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json",".json":"application/json",".txt":"text/plain",".md":"text/plain"};
  protocol.handle("app", async req=>{
    try{
      if(!fromApp(req.url))throw Error();
      const pathname=decodeURIComponent(new URL(req.url).pathname);
      const rel=pathname==="/"? "index.html":pathname.slice(1);
      if(!/^[a-zA-Z0-9_./-]+$/.test(rel) || rel.split("/").includes(".."))throw Error();
      const file=path.resolve(APP_DIR,rel),type=types[path.extname(file)];
      if(!type || !file.startsWith(APP_DIR+path.sep))throw Error();
      return new Response(await readFile(file),{headers:{"Content-Type":type,"X-Content-Type-Options":"nosniff"}});
    }catch{return new Response("Not found",{status:404});}
  });
}
ipcMain.handle("xeroyo:fetch-page",async(e,url)=>{
  if(!e.senderFrame || e.senderFrame!==e.sender.mainFrame || !fromApp(e.senderFrame.url) || typeof url!=="string" || url.length>4096)return {ok:false};
  const ctl=new AbortController();
  let timer;
  try{
    return await Promise.race([readPage(url,ctl.signal),new Promise(resolve=>{
      timer=setTimeout(()=>{ctl.abort();resolve({ok:false});},16000);
    })]);
  }catch{return {ok:false};}finally{clearTimeout(timer);}
});

const {webSearch}=require("./search.js");
let activeSearch=null;
ipcMain.handle("xeroyo:web-search",async(e,q)=>{
  if(!e.senderFrame || e.senderFrame!==e.sender.mainFrame || !fromApp(e.senderFrame.url))return [];
  activeSearch?.abort();
  const ctl=new AbortController();activeSearch=ctl;
  const timer=setTimeout(()=>ctl.abort(),8000);
  try{return await webSearch(q,ctl.signal);}catch{return [];}
  finally{clearTimeout(timer);if(ctl===activeSearch)activeSearch=null;}
});

// Screen help: the page shows what can be shared, the person picks one, and only that pick is handed out, once.
const ours=e=>!!e.senderFrame&&e.senderFrame===e.sender.mainFrame&&fromApp(e.senderFrame.url);
let picked={id:"",at:0};
ipcMain.handle("xeroyo:screens",async e=>{
  if(!ours(e))return [];
  const own=BrowserWindow.fromWebContents(e.sender)?.getMediaSourceId();
  const list=await desktopCapturer.getSources({types:["screen","window"],thumbnailSize:{width:360,height:225}});
  return list.filter(s=>s.id!==own).slice(0,40).map(s=>({id:s.id,name:s.name,image:s.thumbnail.isEmpty()?"":s.thumbnail.toDataURL()}));
});
ipcMain.handle("xeroyo:choose-screen",(e,id)=>{
  if(!ours(e)||typeof id!=="string"||!/^(?:screen|window):[\w:-]{1,60}$/.test(id))return false;
  picked={id,at:Date.now()};return true;
});
async function handOut(request,answer){
  const {id,at}=picked;picked={id:"",at:0};
  // Without a fresh pick by the person nothing is shared.
  let source;
  if(id&&Date.now()-at<20000&&request.frame&&!request.frame.parent&&fromApp(request.frame.url))
    source=(await desktopCapturer.getSources({types:["screen","window"],thumbnailSize:{width:0,height:0}}).catch(()=>[])).find(s=>s.id===id);
  try{answer(source?{video:source}:{});}catch{/* Electron reports a refused request this way */}
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 380, minHeight: 560,
    backgroundColor: "#0f1315",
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
    if (forBrowser(url)) shell.openExternal(url).catch(()=>{});
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (!fromApp(url)) e.preventDefault(); });
  // Right-click: copy, paste and spelling suggestions, as in any Windows app.
  win.webContents.on("context-menu", (_e, on) => {
    const items = on.misspelledWord ? on.dictionarySuggestions.slice(0, 5).map(word => ({ label: word, click: () => win.webContents.replaceMisspelling(word) })) : [];
    if (items.length) items.push({ type: "separator" });
    if (on.isEditable) items.push({ role: "cut", enabled: on.editFlags.canCut }, { role: "copy", enabled: on.editFlags.canCopy }, { role: "paste", enabled: on.editFlags.canPaste }, { type: "separator" }, { role: "selectAll" });
    else if (on.selectionText.trim()) items.push({ role: "copy" });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  // The only frame is the preview of generated pages. It may load its host page and nothing else.
  win.webContents.on("will-frame-navigate", (e) => {
    if (!e.isMainFrame && e.url.split("#")[0] !== ORIGIN + "/preview-frame.html") e.preventDefault();
  });
  // The app makes no WebRTC connections. This stops a generated page from reaching out over WebRTC.
  win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  win.loadURL(ORIGIN + "/index.html");
}

app.whenReady().then(() => {
  if (!FIRST) return;
  serveApp();
  session.defaultSession.setDisplayMediaRequestHandler(handOut);
  // Only the microphone (voice typing, calls, meeting notes), the picked screen, the clipboard and notifications (reminders) may be requested.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    // The preview frame has an app:// address too, but runs generated code. It gets no permissions.
    const trusted=details.isMainFrame!==false && fromApp(details.requestingUrl || wc?.getURL());
    cb(trusted && (permission==="clipboard-sanitized-write" || permission==="notifications" || (permission==="display-capture" && !!picked.id) || (permission==="media" && details.mediaTypes?.length>0 && details.mediaTypes.every(t=>t==="audio"))));
  });
  // Checks that happen without a question follow the same rule. By default Electron says yes to all of them.
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) =>
    details.isMainFrame!==false && fromApp(details.requestingUrl || origin+"/") && (permission==="clipboard-sanitized-write" || permission==="notifications" || (permission==="media" && details.mediaType!=="video")));
  session.defaultSession.setDevicePermissionHandler(() => false);
  if (process.platform === "darwin") {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]));
  } else Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("web-contents-created", (_e, contents) => { contents.on("will-attach-webview", e => e.preventDefault()); });
app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });