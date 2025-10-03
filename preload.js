const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  ping: () => "✅ Preload connected",

  // Subscribe to active window updates from main process
  onActiveWindowChange: (callback) => {
    ipcRenderer.on("active-window", (_event, data) => {
      try {
        callback(data);
      } catch (e) {
        // swallow callback errors
      }
    });
  },

  // Allow renderer to ask main to enable/disable interaction
  send: (channel, payload) => {
    if (channel === "enable-interaction" || channel === "disable-interaction") {
      ipcRenderer.send(channel, payload);
    }
  }
});
