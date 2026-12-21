// Exposes exactly one safe function to the page. No Node.js access.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("xeroyoDesktop", {
  platform: process.platform,
  fetchPage: (url) => ipcRenderer.invoke("xeroyo:fetch-page", String(url)),
});
