// Data Mirror desktop shell (Phase 2 Sprint 10 packaging).
// Serves the Vite production build over a privileged app:// protocol.
// (file:// cannot load ES modules due to CORS null-origin rules, and
// absolute asset paths break — both caused the Sprint 10 blank page.)
// No node integration in the renderer; external links open in the
// system browser, never in-app.
const { app, BrowserWindow, shell, session, protocol } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

const CSP = [
  "default-src 'self' app:",
  "script-src 'self' app:",
  "style-src 'self' app: 'unsafe-inline'",
  "img-src 'self' data: app:",
  "connect-src 'self' app: http://localhost:11434",
  "worker-src 'self' blob: app:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const DIST_DIR = path.join(__dirname, "..", "dist");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".ico": "image/x-icon",
};

function registerAppProtocol() {
  protocol.handle("app", async (request) => {
    try {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname);
      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const filePath = path.normalize(path.join(DIST_DIR, rel));
      if (!filePath.startsWith(DIST_DIR)) {
        return new Response("Forbidden", { status: 403 });
      }
      const data = await fs.readFile(filePath);
      const mime = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
      return new Response(data, { headers: { "content-type": mime } });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

function installCsp() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [CSP],
      },
    });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    backgroundColor: "#0b1220",
    title: "Data Mirror",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // All target=_blank links (provider pages, dispute/opt-out links) open
  // in the user's system browser — never as in-app windows.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  void win.loadURL("app://data-mirror/index.html");
  return win;
}

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

app.whenReady().then(() => {
  registerAppProtocol();
  installCsp();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
