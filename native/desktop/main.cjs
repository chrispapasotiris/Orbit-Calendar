const { app, BrowserWindow, shell, Menu, session, ipcMain, dialog } = require('electron');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const https = require('node:https');
const http = require('node:http');
const os = require('node:os');
const { spawn } = require('node:child_process');

let win;
let activeDownload = null;
const configPath = path.join(__dirname, 'config.json');
let config = {};
try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch {}
try { Object.assign(config, JSON.parse(fs.readFileSync(path.join(__dirname, 'www', 'orbit-config.json'), 'utf8'))); } catch {}
const localIndex = path.join(__dirname, 'www', 'index.html');
// The dev channel must never touch the stable app's profile/data directory.
const CHANNEL = String(process.env.ORBIT_CHANNEL || config.channel || 'stable');
if (CHANNEL === 'dev') {
  app.setName('Orbit Dev');
  app.setPath('userData', path.join(app.getPath('appData'), 'Orbit Dev'));
}
const remoteUrl = (process.env.ORBIT_PAGES_URL || config.pagesUrl || '').trim();

function isReleaseAssetUrl(url) {
  try {
    const u = new URL(url);
    const repo = String(config.repo || '');
    if (u.protocol !== 'https:' || u.hostname !== 'github.com' || !repo) return false;
    // Each channel may only fetch its own release assets.
    const prefix = CHANNEL === 'dev' ? 'dev-' : 'native-';
    return u.pathname.startsWith(`/${repo}/releases/download/${prefix}`);
  } catch { return false; }
}
/** Private dev repo assets are only reachable through the authenticated API. */
function isDevApiAssetUrl(url) {
  try {
    const u = new URL(url);
    const devRepo = String(config.devRepo || '');
    if (CHANNEL !== 'dev' || !devRepo) return false;
    return u.protocol === 'https:' && u.hostname === 'api.github.com'
      && new RegExp(`^/repos/${devRepo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/releases/assets/\\d+$`).test(u.pathname);
  } catch { return false; }
}
/** Hosts GitHub redirects release bytes to. Never send the token here. */
function isAssetCdnUrl(url) {
  return /^https:\/\/objects\.githubusercontent\.com\//.test(url)
    || /^https:\/\/release-assets\.githubusercontent\.com\//.test(url);
}
function safeFilename(name) {
  const base = path.basename(String(name || ''));
  // electron-builder names deb artifacts "amd64" (Debian convention) but AppImage "x86_64".
  const prefix = CHANNEL === 'dev' ? 'Orbit-Dev' : 'Orbit-Calendar';
  const re = new RegExp(`^${prefix}-[0-9.]+-(win-x64\\.exe|linux-x86_64\\.AppImage|linux-(amd64|x86_64)\\.deb)$`);
  return re.test(base) ? base : null;
}
// Paths the user explicitly saved through our own dialog, plus Downloads.
const ownedPaths = new Set();
function rememberOwnedPath(p) { ownedPaths.add(path.resolve(p)); if (ownedPaths.size > 200) ownedPaths.delete(ownedPaths.values().next().value); }
function isOwnedPath(p) {
  if (!p) return false;
  const abs = path.resolve(String(p));
  if (ownedPaths.has(abs)) return true;
  return abs.startsWith(app.getPath('downloads') + path.sep);
}
/** Backups/sync/ICS only. No path traversal, no executables. */
function safeExportName(name) {
  const base = path.basename(String(name || ''));
  return /^[A-Za-z0-9._-]{1,120}\.(json|ics|orbitsync|txt)$/.test(base) && !base.startsWith('.') ? base : null;
}
const MAX_INSTALLER_BYTES = 512 * 1024 * 1024;
const downloadHashes = new Map();
/** Incremental SHA-256: never load a whole installer into RAM. */
function streamHash(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(p);
    s.on('data', c => h.update(c));
    s.on('end', () => resolve(h.digest('hex')));
    s.on('error', reject);
  });
}
function downloadToFile(url, dest, onProgress, redirects = 0, token = '') {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Too many redirects'));
    const headers = { 'User-Agent': 'Orbit-Calendar-Updater' };
    // The token goes ONLY to api.github.com. GitHub answers with a redirect to a
    // pre-signed CDN URL; forwarding the credential there would leak it.
    if (token && isDevApiAssetUrl(url)) {
      headers.Authorization = `Bearer ${token}`;
      headers.Accept = 'application/octet-stream';
    }
    const hash = crypto.createHash('sha256');
    const req = https.get(url, { headers }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const next = new URL(res.headers.location, url).href;
        if (!isReleaseAssetUrl(next) && !isDevApiAssetUrl(next) && !isAssetCdnUrl(next)) {
          return reject(new Error('Redirected outside GitHub Release assets'));
        }
        // Drop the credential unless the next hop is still the API itself.
        const nextToken = isDevApiAssetUrl(next) ? token : '';
        return downloadToFile(next, dest, onProgress, redirects + 1, nextToken).then(resolve, reject);
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const total = Number(res.headers['content-length']) || 0;
      if (total > MAX_INSTALLER_BYTES) { res.resume(); return reject(new Error('Το αρχείο ενημέρωσης είναι υπερβολικά μεγάλο.')); }
      let received = 0;
      const tmp = dest + '.part';
      const out = fs.createWriteStream(tmp);
      activeDownload = { req, res, out, tmp, dest, cancelled: false };
      res.on('data', chunk => {
        received += chunk.length;
        if (received > MAX_INSTALLER_BYTES) { try { fs.unlinkSync(tmp); } catch {} req.destroy(new Error('Το αρχείο ενημέρωσης είναι υπερβολικά μεγάλο.')); return; }
        hash.update(chunk);
        onProgress?.(received / total, received, total);
      });
      res.pipe(out);
      out.on('error', reject);
      res.on('aborted', () => { try { fs.unlinkSync(tmp); } catch {} reject(new Error('Η λήψη ακυρώθηκε.')); });
      out.on('finish', () => {
        out.close(() => {
          fs.rename(tmp, dest, err => {
            if (err) return reject(err);
            if (dest.endsWith('.AppImage')) { try { fs.chmodSync(dest, 0o755); } catch {} }
            downloadHashes.set(dest, hash.digest('hex'));
            activeDownload = null;
            onProgress?.(1, total, total);
            resolve(dest);
          });
        });
      });
    });
    req.setTimeout(60000, () => req.destroy(new Error('Η σύνδεση ενημέρωσης έληξε (timeout).')));
    req.on('error', reject);
  });
}
function installIpcHandlers() {
  ipcMain.handle('orbit:download-installer', async (event, { url, filename, sha256, token }) => {
    const name = safeFilename(filename);
    if (!name || !(isReleaseAssetUrl(url) || isDevApiAssetUrl(url))) throw new Error('Μη επιτρεπτό αρχείο ενημέρωσης.');
    const devToken = isDevApiAssetUrl(url) ? String(token || '') : '';
    if (isDevApiAssetUrl(url) && !devToken) throw new Error('Λείπει το token του ιδιωτικού dev repo. Βάλ\' το στις Ρυθμίσεις → Dev.');
    const expected = String(sha256 || '').trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error('Λείπει το checksum της ενημέρωσης. Η εγκατάσταση ακυρώθηκε για ασφάλεια.');
    const dir = app.getPath('downloads');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, name);
    return downloadToFile(url, dest, (fraction, received, total) => {
      if (!event.sender.isDestroyed()) event.sender.send('orbit:download-progress', { fraction, received, total, filename: name });
      // Live taskbar progress on Windows/Unity-style launchers.
      try { if (win && !win.isDestroyed()) win.setProgressBar(total > 0 ? Math.min(1, received / total) : -1); } catch {}
    }, 0, devToken).then(saved => {
      // Refuse a truncated or substituted installer before it is ever offered.
      const actual = crypto.createHash('sha256').update(fs.readFileSync(saved)).digest('hex');
      if (actual !== expected) {
        try { fs.unlinkSync(saved); } catch {}
        throw new Error('Το αρχείο ενημέρωσης δεν ταιριάζει με το checksum της έκδοσης. Η λήψη ακυρώθηκε για ασφάλεια.');
      }
      return saved;
    }).finally(() => { try { if (win && !win.isDestroyed()) win.setProgressBar(-1); } catch {} });
  });
  ipcMain.handle('orbit:cancel-download', async () => {
    if (activeDownload) {
      activeDownload.cancelled = true;
      try { activeDownload.res.destroy(); } catch {}
      try { activeDownload.out.destroy(); } catch {}
      try { fs.unlinkSync(activeDownload.tmp); } catch {}
      activeDownload = null;
    }
    try { if (win && !win.isDestroyed()) win.setProgressBar(-1); } catch {}
    return true;
  });
  ipcMain.handle('orbit:run-installer', async (_event, filePath) => {
    const p = String(filePath || '');
    if (!p.startsWith(app.getPath('downloads') + path.sep)) throw new Error('Μη επιτρεπτή διαδρομή.');
    if (!/\.(exe|AppImage|deb)$/.test(p)) throw new Error('Μη επιτρεπτός τύπος αρχείου.');
    // Re-hash immediately before executing: closes the verify->run TOCTOU window.
    const expected = downloadHashes.get(p);
    if (!expected) throw new Error('Το αρχείο δεν προήλθε από επαληθευμένη λήψη.');
    const actual = await streamHash(p);
    if (actual !== expected) throw new Error('Το αρχείο άλλαξε μετά την επαλήθευση. Η εγκατάσταση ακυρώθηκε.');
    // 1.6.2: Linux has no "system installer" for AppImage/deb — shell.openPath silently
    // does nothing there, so the update never completed. Perform the install ourselves.
    if (process.platform === 'linux' && p.endsWith('.AppImage')) {
      fs.chmodSync(p, 0o755);
      const running = process.env.APPIMAGE;
      if (running) {
        // Self-replace the running AppImage (rename-over is safe on Linux) and relaunch.
        const tmp = running + '.new';
        fs.copyFileSync(p, tmp); fs.chmodSync(tmp, 0o755); fs.renameSync(tmp, running);
        app.relaunch({ execPath: running }); app.exit(0); return true;
      }
      const child = spawn(p, [], { detached: true, stdio: 'ignore' }); child.unref();
      app.exit(0); return true;
    }
    if (process.platform === 'linux' && p.endsWith('.deb')) {
      // Privileged install via policykit; argv array, no shell interpolation.
      await new Promise((resolve, reject) => {
        const child = spawn('pkexec', ['apt-get', 'install', '-y', p], { stdio: 'ignore' });
        child.on('error', reject);
        child.on('exit', code => code === 0 ? resolve() : reject(new Error('Η εγκατάσταση του .deb ακυρώθηκε ή απέτυχε (κωδικός ' + code + ').')));
      });
      app.relaunch(); app.exit(0); return true;
    }
    const err = await shell.openPath(p);
    if (err) throw new Error(err);
    return true;
  });
  ipcMain.handle('orbit:reveal-file', async (_event, filePath) => {
    const p = String(filePath || '');
    if (!isOwnedPath(p)) throw new Error('Μη επιτρεπτή διαδρομή.');
    shell.showItemInFolder(p);
    return true;
  });
  // Real backup saving: native save dialog + write + read-back verification.
  // The renderer never gets filesystem access; it only hands us the bytes.
  ipcMain.handle('orbit:save-file', async (_event, { name, text, sha256 }) => {
    const safe = safeExportName(name);
    if (!safe) throw new Error('Μη επιτρεπτό όνομα αρχείου.');
    if (typeof text !== 'string' || text.length > 32 * 1024 * 1024) throw new Error('Μη επιτρεπτό μέγεθος δεδομένων.');
    const result = await dialog.showSaveDialog(win, {
      title: 'Αποθήκευση αντιγράφου ασφαλείας',
      defaultPath: path.join(app.getPath('documents'), safe),
      filters: [{ name: 'Orbit', extensions: [safe.split('.').pop()] }],
    });
    if (result.canceled || !result.filePath) return { cancelled: true };
    const dest = result.filePath;
    fs.writeFileSync(dest, text, 'utf8');
    const actual = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
    const bytes = fs.statSync(dest).size;
    rememberOwnedPath(dest);
    return { path: dest, bytes, sha256: actual, verified: !sha256 || actual === String(sha256).toLowerCase() };
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 360,
    minHeight: 600,
    title: 'Orbit Calendar',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#14131d',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      spellcheck: false
    }
  });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    const allowed = url.startsWith(appFileBase()) || (remoteUrl && url.startsWith(remoteUrl));
    if (!allowed) { e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); }
  });
  // Offline-first: the bundled release is the app. GitHub Pages is only an
  // update source the user explicitly consents to in the UI, never an auto-load.
  win.loadFile(localIndex);
}
function appFileBase() {
  try { return require('url').pathToFileURL(app.getAppPath() + path.sep).href; } catch { return 'file:///'; }
}
function isTrustedOrigin(url) {
  if (!url) return false; // fail-closed: an unknown origin gets no permissions
  if (url.startsWith('file://')) return url.startsWith(appFileBase());
  return !!remoteUrl && url.startsWith(remoteUrl);
}
// Electron denies camera/microphone by default, which broke QR sync on desktop.
// Grant only what the calendar actually needs, and only to our own app origin.

// ---------- Live two-way sync host (LAN only, 10-minute window) ----------
// Ο υπολογιστής ανοίγει έναν ΠΡΟΣΩΡΙΝΟ server στο τοπικό δίκτυο. Το κινητό
// σκανάρει ΕΝΑ QR που περιέχει μόνο τη διεύθυνση (ποτέ γεγονότα), βάζει τον
// κωδικό, και οι δύο συσκευές ανταλλάσσουν κρυπτογραφημένα πακέτα αυτόματα.
let syncHost = null;
const syncPending = new Map();
const MAX_SYNC_PENDING = 4;
let syncPeer = null;
function isPrivateAddr(a) {
  const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(a || ''));
  if (!m) return a === '::1' || a === '127.0.0.1';
  const n = [+m[1], +m[2], +m[3], +m[4]];
  if (n.some(x => x > 255)) return false;
  return n[0] === 10 || n[0] === 127 || (n[0] === 192 && n[1] === 168) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31);
}
function safeEnd(res, code, text, headers) {
  if (res.destroyed || res.writableEnded) return;
  try { res.writeHead(code, headers || {}); res.end(text); } catch { /* socket already gone */ }
}
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family !== 'IPv4' || ni.internal) continue;
      const n = ni.address.split('.').map(Number);
      if (n[0] === 10 || (n[0] === 192 && n[1] === 168) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31)) out.push(ni.address);
    }
  }
  return out;
}
function stopSyncHost() {
  if (syncHost) { clearTimeout(syncHost.timer); try { syncHost.server.close(); } catch {} syncHost = null; }
  for (const [, p] of syncPending) { try { p.reject(new Error('Το παράθυρο έκλεισε.')); } catch {} }
  syncPending.clear();
  syncPeer = null;
}
function installSyncIpc() {
  ipcMain.handle('orbit:sync-start', async () => {
    stopSyncHost();
    const hosts = lanAddresses();
    if (!hosts.length) throw new Error('Δεν βρέθηκε τοπικό δίκτυο (Wi-Fi/Ethernet). Συνδέσου στο ίδιο δίκτυο με το κινητό.');
    const token = crypto.randomBytes(24).toString('base64url');
    const ttl = 10 * 60 * 1000;
    const exp = Date.now() + ttl;
    const server = http.createServer((req, res) => {
      res.on('error', () => {}); // a dead socket must never crash the main process
      const peer = String(req.socket.remoteAddress || '');
      const url = String(req.url || '');
      if (req.method !== 'POST' || url !== '/orbit-sync/' + token) { safeEnd(res, 404, 'no'); return; }
      if (!isPrivateAddr(peer)) { safeEnd(res, 403, 'lan only'); return; }
      if (syncPeer && peer !== syncPeer) { safeEnd(res, 403, 'peer mismatch'); return; }
      if (syncPending.size >= MAX_SYNC_PENDING) { safeEnd(res, 429, 'busy'); return; }
      let body = ''; let size = 0;
      req.on('data', c => { size += c.length; if (size > 8 * 1024 * 1024) { safeEnd(res, 413, 'too big'); req.destroy(); return; } body += c; });
      req.on('end', () => {
        if (res.destroyed || res.writableEnded) return;
        if (!syncPeer) syncPeer = peer; // bind the session to the first valid peer
        const id = crypto.randomUUID();
        const timeout = setTimeout(() => { syncPending.delete(id); safeEnd(res, 408, 'timeout'); }, 120000);
        syncPending.set(id, {
          resolve: text => { clearTimeout(timeout); syncPending.delete(id); safeEnd(res, 200, text, { 'Content-Type': 'text/plain' }); },
          reject: err => { clearTimeout(timeout); syncPending.delete(id); safeEnd(res, 400, String(err.message || err), { 'Content-Type': 'text/plain; charset=utf-8' }); },
        });
        // Η αποκρυπτογράφηση γίνεται ΜΟΝΟ στο renderer, με τον κωδικό του χρήστη.
        win?.webContents.send('orbit:sync-incoming', { id, payload: body });
      });
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '0.0.0.0', resolve); });
    const port = server.address().port;
    syncHost = { server, timer: setTimeout(() => { stopSyncHost(); win?.webContents.send('orbit:sync-expired'); }, ttl) };
    return { hosts, port, token, exp };
  });
  ipcMain.handle('orbit:sync-stop', async () => { stopSyncHost(); return true; });
  ipcMain.handle('orbit:sync-reply', async (_e, { id, payload, error }) => {
    const p = syncPending.get(id);
    if (!p) return false;
    if (error) p.reject(new Error(error)); else p.resolve(String(payload || ''));
    return true;
  });
}

function installPermissionHandlers() {
  const allowed = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(allowed.has(permission) && isTrustedOrigin(details?.requestingUrl || wc?.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => {
    return allowed.has(permission) && isTrustedOrigin(origin);
  });
}
app.whenReady().then(() => {
  installPermissionHandlers();
  installIpcHandlers();
  installSyncIpc();
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) { app.quit(); return; }
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', stopSyncHost);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
