// A small store on this device (IndexedDB) for saved chats and messages waiting to be sent. Falls back to memory.
const mem = new Map();
let dbp = null;
const open = () => (dbp ||= new Promise((ok) => {
  try { const r = indexedDB.open('blue-cench', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); }
}));
const run = async (mode, fn) => { const db = await open(); if (!db) return undefined; return new Promise((ok) => { try { const t = db.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ok(undefined); } catch { ok(undefined); } }); };
export const kv = {
  async get(k) { return mem.has(k) ? mem.get(k) : run('readonly', (s) => s.get(k)); },
  async set(k, v) { mem.set(k, v); await run('readwrite', (s) => s.put(v, k)); },
};
export async function wipe() { mem.clear(); await run('readwrite', (s) => s.clear()); }
