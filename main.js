const { app, BrowserWindow, screen, ipcMain } = require("electron");
const path = require("path");
const activeWin = require("active-win");

let win;
let feedInterval = null;

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  win = new BrowserWindow({
    width,
    height,
    title: "Buds AI",
    transparent: true,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    hasShadow: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Default: ignore mouse events (click-through) but forward when elements set pointer-events:auto
  // We will toggle this via IPC when hovering Buds
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile("index.html");
  win.setMenuBarVisibility(false);

  startActiveWindowFeed();
}

// Send active window info periodically
function startActiveWindowFeed() {
  const sendActive = async () => {
    try {
      const info = await activeWin();
      if (!info || !win || win.isDestroyed()) return;

      const payload = {
        title: info.title || "",
        app: (info.owner && info.owner.name) || "",
        ts: Date.now(),
      };
      win.webContents.send("active-window", payload);
    } catch (err) {
      // ignore noisy errors
    }
  };

  sendActive();
  feedInterval = setInterval(sendActive, 2000);
}

app.whenReady().then(createWindow);

// IPC: toggle mouse interaction for the entire window
ipcMain.on("enable-interaction", () => {
  try {
    if (win && !win.isDestroyed()) {
      // Allow the window to receive mouse events (so contextmenu is delivered)
      win.setIgnoreMouseEvents(false);
    }
  } catch (e) {
    // ignore
  }
});
ipcMain.on("disable-interaction", () => {
  try {
    if (win && !win.isDestroyed()) {
      // Re-enable click-through but forward events for elements that set pointer-events:auto
      win.setIgnoreMouseEvents(true, { forward: true });
    }
  } catch (e) {
    // ignore
  }
});

app.on("window-all-closed", () => {
  if (feedInterval) clearInterval(feedInterval);
  if (process.platform !== "darwin") app.quit();
});
