// Turns the Android side (window.BCN) into the same small interface the desktop app has.
if (window.BCN && !window.bcNative) {
  const wait = new Map(), subs = new Set(); let n = 0;
  window.bcnReply = (id, ok, v) => { const p = wait.get(id); if (p) { wait.delete(id); ok ? p[0](v) : p[1](new Error(v)); } };
  window.bcnEvent = (e) => { for (const f of [...subs]) f(e); };
  window.bcNative = { platform: 'android', call: (m, a = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); window.BCN.call(id, m, JSON.stringify(a)); }), on: (f) => { subs.add(f); return () => subs.delete(f); } };
}
