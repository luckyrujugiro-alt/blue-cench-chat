// Starts the offline engine once and connects it to this app: storage, sounds, notifications.
import { Nearby } from './engine.js';
import { app, bus, toast } from '../state.js';
import { TONES } from '../lib/sound.js';
import { dropMsg } from '../drop.js';
let dbp = null, eng = null;
// A small copy of your picture for people around you, so they see a face.
async function smallFace(a) {
  if (!a || a.startsWith('e:')) return a || '';
  try { const b = await (await fetch('/media/' + a)).blob(), i = await createImageBitmap(b), c = document.createElement('canvas'); c.width = c.height = 96; const k = Math.max(96 / i.width, 96 / i.height); c.getContext('2d').drawImage(i, (96 - i.width * k) / 2, (96 - i.height * k) / 2, i.width * k, i.height * k); for (const q of [0.8, 0.6, 0.4]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 8800) return u; } } catch {} return '';
}
const showMe = async (n) => { if (!app.me) return; const f = await smallFace(app.me.avatar); if (n.me.user !== app.me.username || n.me.face !== f) n.setFace(app.me.username, f); };
bus.on('me', () => eng?.then(showMe));
const db = () => (dbp ||= new Promise((ok, no) => { const r = indexedDB.open('blue-cench-nearby', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const run = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
const store = { get: (k) => run('readonly', (s) => s.get(k)), set: (k, v) => run('readwrite', (s) => s.put(v, k)) };
export const hasNative = () => !!window.bcNative;
export async function nearby() {
  if (eng) { const n = await eng; if (!n.me.name && app.me) { await n.setName(app.me.name); showMe(n); if (n.wanted) n.start().catch((e) => toast(e.message, 'error')); } return n; }
  let raf = 0;
  eng = (async () => {
    const n = await new Nearby({ native: window.bcNative, store, onChange: () => { if (!raf) raf = setTimeout(() => { raf = 0; bus.emit('nb'); }, 60); }, onEvent: (e) => on(n, e) }).init();
    if (!n.me.name && app.me) await n.setName(app.me.name); showMe(n);
    try { n.wanted = localStorage.getItem('bc.nearby') !== 'off'; } catch { n.wanted = true; }
    // An iPhone pauses the app in the background and its links die, so start fresh on return.
    let left = 0; if (window.bcNative.platform === 'ios') document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'hidden') { left = Date.now(); return; } if (n.on && left && Date.now() - left > 8000) { await n.stop(); await n.start(); } });
    if (n.wanted && n.me.name) n.start().catch((e) => toast(e.message, 'error'));
    return n;
  })();
  return eng;
}
function on(n, e) {
  const name = n.peers[e.peer]?.name;
  if (e.t === 'drop') return n.msgs(e.peer).then((ms) => { const m = ms.find((x) => x.id === e.id); if (m) dropMsg(e.id, e.peer, e.m, (d) => n.tell(e.peer, { t: 'd', id: e.id, m: d }), () => ({ iceServers: [] }), !!m.mine); });
  if (e.t === 'call' || e.t === 'gone') return bus.emit('nbcall', e);
  if (e.t === 'request') { toast(name + ' wants to chat nearby'); tell(name, 'wants to chat nearby'); }
  if (e.t === 'friend') toast('You and ' + name + ' can chat now');
  if (e.t === 'declined') toast(name + ' said not now');
  if (e.t === 'group') toast('You were added to ' + n.groups[e.group].name);
  if (e.t === 'msg' && e.m.k === 'sos') { tell(e.m.by + ' calls for help', e.m.x); bus.emit('nbsos', { m: e.m, n }); return; }
  if (e.t === 'msg') { const here = document.visibilityState === 'visible' && app.nbOpen === e.chat; if (here) n.read(e.chat); else { TONES.chime(); tell(e.name, e.m.x || { image: 'Photo', voice: 'Voice note', video: 'Video', file: 'File', drop: 'Large file', card: 'Poll, list or game' }[e.m.k]); if (document.visibilityState === 'visible') toast(e.name + ': ' + (e.m.x || 'New message').slice(0, 60)); } }
}
const tell = (title, text) => { if (document.visibilityState !== 'visible') window.bcNative.call('notify', { title, text }).catch(() => {}); };
