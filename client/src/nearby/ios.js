// Turns the iPhone side (a WebKit message handler) into the same small interface the other apps have.
const H = typeof window !== 'undefined' && window.webkit?.messageHandlers?.bc;
if (H && !window.bcNative) {
  const wait = new Map(), subs = new Set(), enc = new TextEncoder(); let n = 0, me = '';
  const raw = (m, a = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); H.postMessage({ id, m, a }); });
  const emit = (e) => { for (const f of [...subs]) f(e); }, text = (s) => { const u = enc.encode(s); let b = ''; for (const x of u) b += String.fromCharCode(x); return btoa(b); };
  window.bcnReply = (id, ok, v) => { const p = wait.get(id); if (p) { wait.delete(id); ok ? p[0](v) : p[1](new Error(v)); } };
  window.bcnEvent = (e) => {
    if (e.t !== 'beacon') return emit(e);
    let m; try { m = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(e.data), (c) => c.charCodeAt(0)))); } catch { return; } const p = Number(m?.p) | 0; if (m?.bc !== 1 || p < 1 || p > 65535) return;
    if (m.k === 'server') emit({ t: 'server', name: String(m.n || '').slice(0, 60), url: `http${m.s ? 's' : ''}://${e.from}:${p}` });
    else if (m.k === 'dev' && m.id !== me) emit({ t: 'found', via: 'wifi', addr: e.from + ':' + p, name: String(m.n || '').slice(0, 40), id: String(m.id || '').slice(0, 24) });
  };
  window.bcNative = {
    platform: 'ios', on: (f) => { subs.add(f); return () => subs.delete(f); },
    async call(m, a = {}) {
      if (m !== 'start') return raw(m, a);
      me = a.id; const p = await raw('start', a); if (p) await raw('beacon', { data: text(JSON.stringify({ bc: 1, k: 'dev', n: a.name, id: a.id, p, q: 1 })) }); // q asks the others to answer
      return { wifi: !!p, bt: false, note: '' };
    },
  };
}
