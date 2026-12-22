// Starts the offline engine once and connects it to this app: storage, sounds, notifications.
import { Nearby } from './engine.js';
import { app, bus, toast } from '../state.js';
import { TONES } from '../lib/sound.js';
let dbp = null, eng = null;
const db = () => (dbp ||= new Promise((ok, no) => { const r = indexedDB.open('blue-cench-nearby', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const run = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
const store = { get: (k) => run('readonly', (s) => s.get(k)), set: (k, v) => run('readwrite', (s) => s.put(v, k)) };
export const hasNative = () => !!window.bcNative;
export async function nearby() {
  if (eng) { const n = await eng; if (!n.me.name && app.me) { await n.setName(app.me.name); if (n.wanted) n.start().catch((e) => toast(e.message, 'error')); } return n; }
  let raf = 0;
  eng = (async () => {
    const n = await new Nearby({ native: window.bcNative, store, onChange: () => { if (!raf) raf = setTimeout(() => { raf = 0; bus.emit('nb'); }, 60); }, onEvent: (e) => on(n, e) }).init();
    if (!n.me.name && app.me) await n.setName(app.me.name);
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
  if (e.t === 'call' || e.t === 'gone') return bus.emit('nbcall', e);
  if (e.t === 'request') { toast(name + ' wants to chat nearby'); tell(name, 'wants to chat nearby'); }
  if (e.t === 'friend') toast('You and ' + name + ' can chat now');
  if (e.t === 'declined') toast(name + ' said not now');
  if (e.t === 'group') toast('You were added to ' + n.groups[e.group].name);
  if (e.t === 'msg') { const here = document.visibilityState === 'visible' && app.nbOpen === e.chat; if (here) n.read(e.chat); else { TONES.chime(); tell(e.name, e.m.x || { image: 'Photo', voice: 'Voice note', video: 'Video', file: 'File' }[e.m.k]); if (document.visibilityState === 'visible') toast(e.name + ': ' + (e.m.x || 'New message').slice(0, 60)); } }
}
const tell = (title, text) => { if (document.visibilityState !== 'visible') window.bcNative.call('notify', { title, text }).catch(() => {}); };
