// Blue Cench for Windows, Mac and Linux: runs the server on this computer, shows it in a window, and adds nearby chat.
import { app, net as web, systemPreferences, BrowserWindow, ipcMain, session, shell, dialog, Notification, Menu, Tray, nativeImage, utilityProcess } from 'electron';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Lan } from './lan.mjs';
import { Bt } from './bt.mjs';
import { Tunnel } from './tunnel.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), WIN = process.platform === 'win32', MAC = process.platform === 'darwin', ICON = path.join(ROOT, 'client', 'icon-512.png');
if (process.env.BC_PROFILE) app.setPath('userData', process.env.BC_PROFILE); // lets tests run two copies
if (!app.requestSingleInstanceLock()) app.quit();
if (WIN) app.setAppUserModelId('com.bluecench.app');
let win, tray, srv, base, quitting = false, trust = {};
const TRUST = () => path.join(app.getPath('userData'), 'trusted.json');
const free = (p) => new Promise((ok) => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(p, '0.0.0.0', () => s.close(() => ok(true))); });
const port = async (p) => { for (let i = 0; i < 40; i++) if (await free(p + i)) return p + i; return p; };
async function startServer() {
  const PORT = await port(Number(process.env.PORT) || 3000), HTTPS_PORT = await port(Number(process.env.HTTPS_PORT) || 3443), dir = path.join(app.getPath('userData'), 'server'), env = { ...process.env };
  const cfg = path.join(app.getPath('userData'), '.env'); // the same settings as .env.example, for email or a call relay
  if (fs.existsSync(cfg)) for (const l of fs.readFileSync(cfg, 'utf8').split(/\r?\n/)) { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m && m[2]) env[m[1]] = m[2]; }
  srv = utilityProcess.fork(path.join(ROOT, 'server', 'index.js'), [], { stdio: 'pipe', serviceName: 'Blue Cench server', env: { ...env, PORT: String(PORT), HTTPS_PORT: String(HTTPS_PORT), DATA_DIR: dir } });
  let log = ''; srv.stderr.on('data', (d) => { log = (log + d).slice(-3000); console.error(String(d)); });
  await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('The server did not start in time.\n' + log)), 90000); srv.stdout.on('data', (d) => { if (String(d).includes('is running')) { clearTimeout(t); ok(); } }); srv.once('exit', () => { clearTimeout(t); no(new Error(log || 'The server stopped.')); if (!quitting && base) { dialog.showErrorBox('Blue Cench stopped', log || 'The server stopped. Open Blue Cench again.'); app.quit(); } }); });
  base = 'http://localhost:' + PORT;
}
// ---------- nearby ----------
const send = (e) => win && !win.isDestroyed() && win.webContents.send('bc', e);
const own = () => new Set(Object.values(os.networkInterfaces()).flat().map((a) => a.address));
const lan = new Lan((e) => { if (e.t === 'server' && own().has(new URL(e.url).hostname)) return; send(e); }, process.env.BC_LAN_PORT ? { port: +process.env.BC_LAN_PORT, targets: ['127.255.255.255'] } : {});
const bt = new Bt(send, path.join(HERE, 'bin', WIN ? 'btbridge.exe' : 'btbridge'));
const tunnel = new Tunnel({ dir: path.join(app.getPath('userData'), 'tools'), emit: send, fetcher: (u) => web.fetch(u), program: process.env.BC_TUNNEL });
// Large files are written into Downloads as they arrive. The page chooses only the name, never the place.
const open_ = new Map(); let fileNo = 0;
async function fopen(a) {
  const dir = app.getPath('downloads'); fs.mkdirSync(dir, { recursive: true }); const n = path.basename(String(a.name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).replace(/^\.+|[. ]+$/g, '').slice(0, 160) || 'file', x = path.extname(n), stem = n.slice(0, n.length - x.length);
  const st = await fs.promises.statfs(dir).catch(() => null); if (st && st.bavail * st.bsize < Number(a.size || 0) + 5e7) throw new Error('There is not enough space on this device.');
  for (let i = 0; i < 500; i++) { const f = path.join(dir, i ? `${stem} (${i})${x}` : n); if (fs.existsSync(f)) continue; try { const h = await fs.promises.open(f + '.part', 'wx'), id = 'f' + ++fileNo; open_.set(id, { h, f }); return id; } catch (e) { if (e.code !== 'EEXIST') throw new Error('This file cannot be saved in Downloads.'); } }
  throw new Error('This file cannot be saved in Downloads.');
}
async function fclose(a) { const o = open_.get(a.id); if (!o) return ''; open_.delete(a.id); await o.h.close(); if (!a.ok) { await fs.promises.rm(o.f + '.part', { force: true }); return ''; } await fs.promises.rename(o.f + '.part', o.f); return 'Downloads as ' + path.basename(o.f); }
const pick = (c) => (String(c)[0] === 'b' ? bt : lan);
const DO = {
  start: async (a) => { const wifi = await lan.start({ name: String(a.name || '').slice(0, 40), id: String(a.id || '').slice(0, 24) }); if (MAC) return { wifi, bt: false, note: 'Bluetooth chat is not available on Mac' }; bt.start(); return { wifi, bt: !!bt.on }; },
  stop: () => { lan.stop(); bt.stop(); }, scan: () => { lan.say?.(); return bt.scan(); },
  connect: (a) => (/^[0-9A-F:]{17}$/.test(a.addr) ? bt.connect(a.addr) : /^[\d.]+:\d+$/.test(a.addr) ? lan.connect(a.addr) : Promise.reject(new Error('That address is not valid.'))),
  send: (a) => pick(a.conn).send(String(a.conn), String(a.data)), close: (a) => pick(a.conn).close(String(a.conn)),
  share: () => tunnel.start(new URL(base).port), shared: () => tunnel.url, unshare: () => tunnel.stop(),
  fopen, fclose, fwrite: async (a) => { const o = open_.get(a.id); if (!o) throw new Error('That file is closed.'); await o.h.write(Buffer.from(String(a.data), 'base64')); },
  perms: () => ({ bluetooth: 'granted' }), ask: () => true,
  notify: (a) => { const n = new Notification({ title: String(a.title || 'Blue Cench').slice(0, 60), body: String(a.text || '').slice(0, 200), icon: ICON }); n.on('click', show); n.show(); },
  openServer: (a) => { const u = new URL(String(a.url)); if (!/^https?:$/.test(u.protocol)) throw new Error('That address is not valid.'); page(u.origin); },
};
ipcMain.handle('bc', async (ev, m, a) => { try { if (new URL(ev.senderFrame.url).origin !== base || !Object.hasOwn(DO, m)) throw new Error('Not allowed.'); return { v: (await DO[m](a)) ?? null }; } catch (e) { return { x: e.message }; } });
// ---------- windows ----------
const show = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
const LOOK = { width: 1280, height: 840, minWidth: 380, minHeight: 560, backgroundColor: '#04070d', icon: ICON, autoHideMenuBar: true };
function guard(w, home) {
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto|tel):/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { let o; try { o = new URL(url).origin; } catch {} if (o !== home) { e.preventDefault(); if (/^(https?|mailto|tel):/.test(url)) shell.openExternal(url); } });
}
function page(home) { const w = new BrowserWindow({ ...LOOK, webPreferences: { sandbox: true } }); w.setMenu(null); guard(w, home); w.loadURL(home).catch(() => dialog.showErrorBox('Cannot open this Blue Cench', home + ' did not answer. Check that it is running and that both computers are on the same Wi-Fi.')); }
app.on('second-instance', show);
app.on('before-quit', () => { quitting = true; });
// Computers at home have a home-made certificate. Ask once for each, and refuse if it later changes.
app.on('certificate-error', (e, wc, url, error, cert, done) => {
  const h = new URL(url).host, ip = h.split(':')[0]; if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.)/.test(ip)) return done(false);
  e.preventDefault(); if (trust[h] === cert.fingerprint) return done(true);
  const r = dialog.showMessageBoxSync({ type: trust[h] ? 'warning' : 'question', buttons: ['Cancel', 'Connect'], defaultId: 1, cancelId: 0, title: 'Blue Cench', message: trust[h] ? `The identity of ${ip} has changed` : `Connect to the Blue Cench at ${ip}?`, detail: (trust[h] ? 'This happens after it was installed again, but it can also be someone else. ' : 'Continue only if you know whose computer this is. ') + `\n\nCertificate: ${cert.fingerprint}` });
  if (r === 1) { trust[h] = cert.fingerprint; fs.writeFileSync(TRUST(), JSON.stringify(trust)); } done(r === 1);
});
app.whenReady().then(async () => {
  try { trust = JSON.parse(fs.readFileSync(TRUST(), 'utf8')); } catch {}
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Blue Cench', submenu: [{ role: 'reload', label: 'Reload' }, { role: 'togglefullscreen', label: 'Full screen' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'quit', label: 'Quit' }] }, { role: 'editMenu' }]));
  const OK = ['media', 'notifications', 'geolocation', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read', 'display-capture', 'mediaKeySystem'];
  session.defaultSession.setPermissionRequestHandler(async (wc, p, cb, d) => { if (MAC && p === 'media') for (const [t, k] of [['audio', 'microphone'], ['video', 'camera']]) if (d?.mediaTypes?.includes(t) && !(await systemPreferences.askForMediaAccess(k))) return cb(false); cb(OK.includes(p)); }); session.defaultSession.setPermissionCheckHandler((wc, p) => OK.includes(p));
  win = new BrowserWindow({ ...LOOK, webPreferences: { preload: path.join(HERE, 'preload.cjs'), sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  win.on('close', (e) => { if (!quitting && tray) { e.preventDefault(); win.hide(); } }); win.on('closed', () => { win = null; });
  win.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;height:100vh;display:grid;place-items:center;background:#04070d;color:#aebace;font:16px system-ui">Starting Blue Cench</body>'));
  try { await startServer(); } catch (e) { dialog.showErrorBox('Blue Cench could not start', e.message); quitting = true; return app.quit(); }
  guard(win, base); await win.loadURL(base);
  try { tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32 })); tray.setToolTip('Blue Cench'); tray.on('click', show); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Blue Cench', click: show }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }])); } catch { tray = null; }
});
app.on('activate', show);
app.on('window-all-closed', () => { if (!tray || quitting) app.quit(); });
app.on('will-quit', () => { lan.stop(); bt.stop(); tunnel.stop(); srv?.kill(); });
