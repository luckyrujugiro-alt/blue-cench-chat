// Talks to the server: actions over HTTP, uploads with progress, live events over one WebSocket.
import { app, bus } from './state.js';
import { kv, wipe } from './lib/kv.js';

export class ApiError extends Error { constructor(code, message, status) { super(message); this.code = code; this.status = status; } }
const OPEN = new Set(['login', 'signup', 'ping', 'forgot', 'resetPassword', 'verifyEmail']);
const WAKE = 'The server is waking up. Wait a minute and try again.';
const OFF = 'You are offline. Check your connection and try again.';

export async function call(method, args = {}) {
  let r;
  try { r = await fetch('/rpc/' + method, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-blue-cench': '1' }, body: JSON.stringify(args) }); } catch { throw new ApiError('network', OFF); }
  let j = null; try { j = await r.json(); } catch {}
  if (!j || !j.ok) {
    const e = (j && j.error) || {};
    if (j && r.status === 401 && !OPEN.has(method)) bus.emit('expired');
    if (!j) throw new ApiError('network', WAKE); // not our server: a host that is waking up or restarting answered
    throw new ApiError(e.code || 'error', e.message || 'Something went wrong. Please try again.', r.status);
  }
  return j.data;
}
export const api = new Proxy({}, { get: (_, m) => (a) => call(m, a) });

export function uploadFile(blob, { kind = 'image', w = 0, h: ht = 0, dur = 0, name = '' } = {}, onProgress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(), p = new URLSearchParams({ kind, w, h: ht, dur, name });
    x.open('POST', '/upload?' + p);
    x.setRequestHeader('x-blue-cench', '1');
    x.setRequestHeader('content-type', (blob.type || 'application/octet-stream').split(';')[0]);
    if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onerror = x.ontimeout = () => no(new ApiError('network', OFF));
    x.onload = () => {
      let j = null; try { j = JSON.parse(x.responseText); } catch {}
      if (j && j.ok) return ok(j.data);
      if (j && x.status === 401) bus.emit('expired');
      no(new ApiError(j?.error?.code || (!j ? 'network' : 'error'), j?.error?.message || 'The upload failed. Please try again.'));
    };
    x.send(blob);
  });
}
export const uploadImage = (blob, w, ht) => uploadFile(blob, { w, h: ht });
export const mediaUrl = (id) => (id ? '/media/' + id : '');
export const loadMedia = (id) => Promise.resolve(mediaUrl(id));

// ---------- session ----------
export async function initApi() {
  const j = await call('ping');
  if (j.app !== 'blue-cench') throw new ApiError('network', 'This address is not a Blue Cench server.');
  Object.assign(app, { firstRun: j.firstRun, mail: j.mail, pushKey: j.push });
}
export async function restoreSession() {
  const last = (() => { try { return JSON.parse(localStorage.getItem('bc.me')); } catch { return null; } })();
  if (!last) { try { app.me = await call('me'); } catch (e) { if (e.code !== 'unauthorized') throw e; } if (app.me) signedIn(app.me); return; }
  try { app.me = await call('me'); } catch (e) {
    if (e.code === 'unauthorized') { app.me = null; forget(); return; } // only the server itself can say that a person is signed out
    app.me = last; // offline, waking up or busy: stay in, with the saved chats
  }
  signedIn(app.me);
}
function signedIn(me) { app.me = me; saveMe(); startEvents(); }
export const saveMe = () => { try { localStorage.setItem('bc.me', JSON.stringify(app.me)); } catch {} };
export async function authenticate(method, args) { const r = await call(method, args); app.firstRun = false; signedIn(r.me); return r; }
export function forget() { stopEvents(); app.me = null; try { localStorage.removeItem('bc.me'); } catch {} wipe(); }
export async function doLogout() {
  try { const r = await navigator.serviceWorker?.getRegistration(); const s = await r?.pushManager?.getSubscription(); if (s) { await call('pushOff', { endpoint: s.endpoint }); await s.unsubscribe(); } } catch {}
  try { await call('logout'); } catch {}
  forget(); bus.emit('loggedout');
}

// ---------- live events ----------
let ws = null, want = false, wait = 800, timer = 0, lastIn = 0;
const setOnline = (v) => { if (app.online !== v) { app.online = v; bus.emit('online', v); } };
export function startEvents() { want = true; connect(); }
export function stopEvents() { want = false; clearTimeout(timer); if (ws) { ws.onclose = null; ws.close(); ws = null; } setOnline(false); }
function connect() {
  clearTimeout(timer);
  if (!want || (ws && ws.readyState < 2)) return;
  const s = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws = s;
  s.onmessage = (e) => {
    lastIn = Date.now();
    const d = JSON.parse(e.data);
    if (!app.online && d.t !== 'hello' && d.t !== 'logout') { setOnline(true); bus.emit('hello'); } // the old socket survived a short drop
    if (d.t === 'hello') { wait = 800; setOnline(true); bus.emit('hello'); }
    else if (d.t === 'logout') bus.emit('expired');
    else if (d.t !== 'pong') bus.emit('evt', d);
  };
  s.onclose = () => { if (ws !== s) return; ws = null; setOnline(false); if (want) { timer = setTimeout(connect, wait * (0.7 + Math.random() * 0.6)); wait = Math.min(wait * 1.8, 15000); } };
}
export function wsSend(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; }
// A phone that changes network can leave a dead socket that looks open: test it, and drop it if nothing answers.
setInterval(() => { if (!ws || ws.readyState !== 1) return; if (Date.now() - lastIn > 40000) { const s = ws; ws = null; s.onclose = null; s.close(); setOnline(false); connect(); } else if (Date.now() - lastIn > 20000) wsSend({ t: 'ping' }); }, 5000);
const kick = () => { wait = 800; if (want) { if (ws && ws.readyState === 1) wsSend({ t: 'ping' }); else connect(); } };
addEventListener('online', kick);
addEventListener('offline', () => setOnline(false));
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && kick());
export { kv };
