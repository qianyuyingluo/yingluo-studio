const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("yingluoStudio", {
  isDesktop: true,
  chatCompletion(payload) {
    return ipcRenderer.invoke("yingluo:chat-completions", payload);
  }
});
