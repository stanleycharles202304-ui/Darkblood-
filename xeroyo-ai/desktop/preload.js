// Exposes a limited set of readers to the page. No Node.js access.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("xeroyoDesktop", {
  platform: process.platform,
  webSearch: (q)=>ipcRenderer.invoke("xeroyo:web-search",q),
  screens: () => ipcRenderer.invoke("xeroyo:screens"),
  chooseScreen: (id) => ipcRenderer.invoke("xeroyo:choose-screen", String(id)),
  fetchPage: (url) => ipcRenderer.invoke("xeroyo:fetch-page", String(url)),
});