import { app, BrowserWindow, ipcMain } from "electron/main";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:5173";
const INSTALL_DATA_DIR_NAME = "yingluo-studio-data";
const VIDEO_ASSET_CANDIDATES = ["video-splash.mp4", "video.mp4"];
const ICON_ASSET_NAME = "logo.ico";

let mainWindow = null;
let splashWindow = null;
let mainWindowReady = false;
let splashFinished = false;

function canUseDirectory(targetPath) {
  try {
    fs.mkdirSync(targetPath, { recursive: true });
    const probePath = path.join(targetPath, `.write-test-${process.pid}`);
    fs.writeFileSync(probePath, "ok");
    fs.rmSync(probePath, { force: true });
    return true;
  } catch {
    return false;
  }
}

function configureStoragePaths() {
  if (!app.isPackaged) {
    return;
  }

  const installDir = path.dirname(process.execPath);
  const rootDataDir = path.join(installDir, INSTALL_DATA_DIR_NAME);
  const sessionDataDir = path.join(rootDataDir, "session");
  const logsDir = path.join(rootDataDir, "logs");

  if (
    !canUseDirectory(rootDataDir) ||
    !canUseDirectory(sessionDataDir) ||
    !canUseDirectory(logsDir)
  ) {
    return;
  }

  app.setPath("userData", rootDataDir);
  app.setPath("sessionData", sessionDataDir);
  app.setAppLogsPath(logsDir);
}

function resolveRuntimeAssetPath(filename) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "assets", filename);
  }

  return path.join(app.getAppPath(), "build", filename);
}

function resolveExistingRuntimeAssetPath(filenames) {
  for (const filename of filenames) {
    const resolvedPath = resolveRuntimeAssetPath(filename);
    if (fs.existsSync(resolvedPath)) {
      return resolvedPath;
    }
  }

  return null;
}

function getAppIconPath() {
  const iconPath = resolveRuntimeAssetPath(ICON_ASSET_NAME);
  return fs.existsSync(iconPath) ? iconPath : undefined;
}

function getSplashVideoPath() {
  return resolveExistingRuntimeAssetPath(VIDEO_ASSET_CANDIDATES);
}

function tryShowMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  if (!mainWindowReady || !splashFinished) {
    return;
  }

  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }

  splashWindow = null;
  mainWindow.show();
  mainWindow.focus();
}

function markSplashFinished() {
  if (splashFinished) {
    return;
  }

  splashFinished = true;
  tryShowMainWindow();
}

function createSplashWindow(videoPath, iconPath) {
  splashWindow = new BrowserWindow({
    width: 1040,
    height: 620,
    resizable: false,
    minimizable: false,
    maximizable: false,
    frame: false,
    show: true,
    center: true,
    alwaysOnTop: true,
    backgroundColor: "#e7f6ff",
    icon: iconPath,
    webPreferences: {
      backgroundThrottling: false,
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  splashWindow.on("closed", () => {
    splashWindow = null;
    markSplashFinished();
  });

  splashWindow.loadFile(path.join(__dirname, "splash.html"), {
    query: {
      video: pathToFileURL(videoPath).toString()
    }
  });
}

function normalizeApiUrl(value) {
  const input = String(value || "").trim();

  if (!input) {
    return "";
  }

  const trimmed = input.replace(/\/+$/, "");
  const lower = trimmed.toLowerCase();

  if (lower.endsWith("/chat/completions")) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);

    if (lower.endsWith("/v1")) {
      return `${trimmed}/chat/completions`;
    }

    if (!url.pathname || url.pathname === "/") {
      return `${trimmed}/v1/chat/completions`;
    }

    return `${trimmed}/chat/completions`;
  } catch {
    return trimmed;
  }
}

function createMainWindow(iconPath) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 760,
    show: false,
    backgroundColor: "#dff2ff",
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs")
    }
  });

  mainWindow.on("ready-to-show", () => {
    mainWindowReady = true;
    tryShowMainWindow();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    mainWindowReady = false;
  });

  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  } else {
    mainWindow.loadURL(DEV_SERVER_URL);
  }
}

ipcMain.on("yingluo:splash-finished", () => {
  markSplashFinished();
});

ipcMain.handle("yingluo:chat-completions", async (_event, payload) => {
  const { apiUrl, apiKey, requestBody } = payload ?? {};
  const resolvedApiUrl = normalizeApiUrl(apiUrl);

  if (!resolvedApiUrl) {
    throw new Error("No valid API URL is configured.");
  }

  const headers = {
    "Content-Type": "application/json"
  };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let response;
  try {
    response = await fetch(resolvedApiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody)
    });
  } catch (error) {
    throw new Error(`Network request failed: ${error.message}`);
  }

  const responseText = await response.text();
  let data;

  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        `Request failed, HTTP 404. Please check whether the API URL is correct. Current endpoint: ${resolvedApiUrl}`
      );
    }

    const message =
      data?.error?.message ||
      responseText ||
      `Request failed, HTTP ${response.status}. Current endpoint: ${resolvedApiUrl}`;
    throw new Error(message);
  }

  return data;
});

configureStoragePaths();

app.whenReady().then(() => {
  const iconPath = getAppIconPath();
  const splashVideoPath = getSplashVideoPath();

  splashFinished = !splashVideoPath;
  mainWindowReady = false;

  if (!splashFinished) {
    createSplashWindow(splashVideoPath, iconPath);
  }

  createMainWindow(iconPath);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const nextIconPath = getAppIconPath();
      const nextSplashVideoPath = getSplashVideoPath();

      splashFinished = !nextSplashVideoPath;
      mainWindowReady = false;

      if (!splashFinished) {
        createSplashWindow(nextSplashVideoPath, nextIconPath);
      }

      createMainWindow(nextIconPath);
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
