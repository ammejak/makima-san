const { app, BrowserWindow, globalShortcut, Menu, Tray, nativeImage, screen, shell } = require('electron');
const path = require('path');

const PET_URL = process.env.MAKIMA_PET_URL || 'http://127.0.0.1:8000/?companion=1&pet=1';
const PET_ORIGIN = (() => { try { return new URL(PET_URL).origin; } catch { return 'http://127.0.0.1:8000'; } })();
const ALLOWED_PERMS = new Set(['media', 'display-capture', 'audioCapture', 'videoCapture']);

let win = null;
let tray = null;
let clickThrough = false;

function createPetWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const winW = 460;
  const winH = 640;

  win = new BrowserWindow({
    width: winW,
    height: winH,
    x: Math.max(0, width - winW - 24),
    y: Math.max(0, height - winH - 12),
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    skipTaskbar: false,
    backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadURL(PET_URL);

  // Only allow media/capture permissions for the trusted local pet origin
  win.webContents.session.setPermissionRequestHandler((wc, permission, callback) => {
    try {
      const origin = new URL(wc.getURL()).origin;
      callback(origin === PET_ORIGIN && ALLOWED_PERMS.has(permission));
    } catch {
      callback(false);
    }
  });

  // Prevent unexpected top-level navigations away from the trusted pet origin
  win.webContents.on('will-navigate', (e, targetUrl) => {
    try {
      if (new URL(targetUrl).origin !== PET_ORIGIN) e.preventDefault();
    } catch {
      e.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('closed', () => { win = null; });
}

function setClickThrough(enabled) {
  clickThrough = !!enabled;
  if (win) {
    win.setIgnoreMouseEvents(clickThrough, { forward: true });
  }
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Makima Desktop Pet', enabled: false },
    { type: 'separator' },
    {
      label: clickThrough ? '✓ Click-Through ON (Ctrl+Shift+T)' : 'Click-Through OFF (Ctrl+Shift+T)',
      click: () => setClickThrough(!clickThrough)
    },
    {
      label: 'Always On Top',
      type: 'checkbox',
      checked: win ? win.isAlwaysOnTop() : true,
      click: (item) => { if (win) win.setAlwaysOnTop(item.checked, 'screen-saver'); }
    },
    {
      label: 'Reload Pet',
      click: () => { if (win) win.loadURL(PET_URL); }
    },
    { type: 'separator' },
    { label: 'Quit Desktop Pet', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
}

app.whenReady().then(() => {
  createPetWindow();

  // Create simple crimson-gold tray icon from inline SVG data URL
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#1c0d13"/><circle cx="16" cy="16" r="10" fill="none" stroke="#f2b866" stroke-width="2.5"/><circle cx="16" cy="16" r="5" fill="none" stroke="#e05a6d" stroke-width="2"/><circle cx="16" cy="16" r="2" fill="#f2b866"/></svg>`;
  const icon = nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
  tray = new Tray(icon);
  tray.setToolTip('Makima Desktop Pet (Ctrl+Shift+T for click-through)');
  updateTrayMenu();

  globalShortcut.register('CommandOrControl+Shift+T', () => {
    setClickThrough(!clickThrough);
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
