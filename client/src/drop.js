// Files of any size, straight from one device to the other over an encrypted WebRTC channel. Nothing is stored on the server.
// The receiver writes each part to its disk as it comes, and says how far it is, so memory stays small. If the connection
// breaks, both sides connect again and go on from the last part that reached the disk.
import { bus } from './state.js';
export const D = new Map(); // key -> { st, done, size, rate, err, out }
const held = new Map(), runs = new Map(), PART = 4 << 20, WINDOW = 48 << 20;
const up = (k, o) => { D.set(k, { ...D.get(k), ...o }); bus.emit('drop:' + k); };
export const hold = (key, file) => { held.set(String(key), file); };
export const holds = (key) => held.has(String(key));
export const active = () => [...D.values()].some((d) => d.st === 'on');
addEventListener('beforeunload', (e) => { if (active()) e.preventDefault(); });

// ---------- where the file is saved ----------
export async function sink(name, size, mime) {
  const n = window.bcNative;
  if (n && n.platform !== 'ios') { // the apps write into the Downloads folder
    const id = await n.call('fopen', { name, mime, size }), enc = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    return { write: async (u) => { for (let o = 0; o < u.length; o += 786432) await n.call('fwrite', { id, data: enc(u.subarray(o, o + 786432)) }); }, close: () => n.call('fclose', { id, ok: true }).then((p) => (typeof p === 'string' ? p : 'Downloads')), abort: () => n.call('fclose', { id, ok: false }).catch(() => {}) };
  }
  if (window.showSaveFilePicker) { const h = await showSaveFilePicker({ suggestedName: name }), w = await h.createWritable(); return { write: (u) => w.write(u), close: () => w.close().then(() => h.name), abort: () => w.abort().catch(() => {}) }; }
  const est = await navigator.storage?.estimate?.().catch(() => null), room = est ? est.quota - est.usage : 0;
  const give = (f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 600000); return 'Downloads'; };
  if (navigator.storage?.getDirectory && window.FileSystemFileHandle?.prototype.createWritable && room > size * 1.02) {
    const dir = await navigator.storage.getDirectory(), id = 'drop-' + Date.now(), h = await dir.getFileHandle(id, { create: true }), w = await h.createWritable();
    return { write: (u) => w.write(u), close: async () => { await w.close(); setTimeout(() => dir.removeEntry(id).catch(() => {}), 1800000); return give(await h.getFile()); }, abort: async () => { await w.abort().catch(() => {}); dir.removeEntry(id).catch(() => {}); } };
  }
  if (size > 700e6) throw new Error('This browser cannot save files this big. Open Blue Cench in Chrome or Edge, or use the Windows, Mac, Linux or Android app.');
  const parts = []; return { write: async (u) => { parts.push(u.slice()); }, close: async () => give(new Blob(parts, { type: mime })), abort: async () => { parts.length = 0; } };
}

// ---------- one transfer. say(data) sends a small message to the other device ----------
const pcOf = (ice, r) => { const p = new RTCPeerConnection(ice); p.onicecandidate = (e) => e.candidate && r.say({ k: 'ice', c: e.candidate.toJSON() }); r.pc = p; r.ice = []; return p; };
const speed = (r, key, done) => { const t = Date.now(); r.log = (r.log || []).filter((x) => t - x[0] < 4000); r.log.push([t, done]); const [a, b] = r.log[0]; if (t - (r.shown || 0) > 200 || done === r.size) { r.shown = t; up(key, { st: 'on', done, rate: t > a ? ((done - b) / (t - a)) * 1000 : 0 }); } };
export async function fetchDrop(key, f, say, ice) { // receiving side; must start from a tap, because the browser may ask where to save
  key = String(key); if (runs.has(key)) return; const r = { size: f.size, say, got: 0, wrote: 0, q: Promise.resolve(), ice: [], getIce: ice }; runs.set(key, r); up(key, { st: 'ask', done: 0, size: f.size, err: '', out: '' });
  try { r.sink = await sink(f.name, f.size, f.mime); } catch (e) { runs.delete(key); return up(key, { st: '', err: e.name === 'AbortError' ? '' : e.message }); }
  r.ask = async () => { if (r.over) return; r.pc?.close(); r.dc = null; r.try = (r.try || 0) + 1; r.got = r.wrote; r.buf = []; r.n = 0; up(key, { st: r.wrote ? 'wait' : 'ask' }); clearTimeout(r.t); r.t = setTimeout(() => r.ask(), 12000); say({ k: 'want', off: r.wrote }); };
  r.fail = (m) => { if (r.over) return; r.over = true; clearTimeout(r.t); r.pc?.close(); runs.delete(key); r.sink.abort(); if (m) say({ k: 'stop' }); up(key, { st: '', err: m || '' }); };
  await r.ask();
}
export function cancelDrop(key) { key = String(key); for (const [k, r] of [...runs]) if (k === key || k.startsWith(key + '|')) { r.say({ k: 'stop' }); if (r.fail) r.fail(''); else { r.over = true; r.pc?.close(); runs.delete(k); up(key, { st: '' }); } } }
function flush(key, r, last) { const u = new Uint8Array(r.n); let o = 0; for (const b of r.buf) { u.set(b, o); o += b.length; } r.buf = []; r.n = 0; r.q = r.q.then(async () => { if (r.over) return; await r.sink.write(u); r.wrote += u.length; if (r.dc?.readyState === 'open') r.dc.send(JSON.stringify({ ack: r.wrote })); speed(r, key, r.wrote); if (last) { r.over = true; clearTimeout(r.t); up(key, { st: 'save' }); const out = await r.sink.close(); r.dc?.send(JSON.stringify({ end: 1 })); setTimeout(() => r.pc.close(), 1500); runs.delete(key); up(key, { st: 'done', done: r.size, out: out || '' }); } }).catch((e) => r.fail(/quota|space/i.test(e.name + e.message) ? 'There is not enough space on this device.' : e.message)); }
// Everything the other device says about a transfer comes through here. who: which device it is.
export async function dropMsg(key, who, d, say, ice, mine) {
  key = String(key); if (!d) return;
  if (mine) { // sending side
    const rk = key + '|' + who, f = held.get(key);
    if (d.k === 'want') {
      if (!f) return say({ k: 'none' }); runs.get(rk)?.pc?.close();
      const r = { size: f.size, say, ack: Number(d.off) || 0 }; runs.set(rk, r); up(key, { st: 'on', size: f.size, err: '' });
      const p = pcOf(await ice(), r), dc = p.createDataChannel('f', { ordered: true }); dc.bufferedAmountLowThreshold = 2 << 20; r.dc = dc;
      dc.onmessage = (e) => { const m = JSON.parse(e.data); if (m.ack) { r.ack = m.ack; r.wake?.(); speed(r, key, r.ack); } if (m.end) { r.over = true; runs.delete(rk); up(key, { st: 'done', done: f.size }); } };
      dc.onopen = () => pump(f, r, dc, p).catch((e) => { if (runs.get(rk) === r && !r.over) up(key, { st: '', err: e.name === 'NotReadableError' || e.name === 'NotFoundError' ? 'The file was moved or changed. Send it again.' : '' }); });
      p.onconnectionstatechange = () => { if (['failed', 'closed'].includes(p.connectionState) && runs.get(rk) === r && !r.over) { r.over = true; r.wake?.(); runs.delete(rk); up(key, { st: 'wait' }); } };
      await p.setLocalDescription(await p.createOffer()); return say({ k: 'offer', sdp: p.localDescription.sdp });
    }
    const r = runs.get(rk); if (!r) return;
    if (d.k === 'answer') { await r.pc.setRemoteDescription({ type: 'answer', sdp: String(d.sdp) }); r.set = true; for (const c of r.ice.splice(0)) r.pc.addIceCandidate(c).catch(() => {}); }
    else if (d.k === 'ice') { if (r.set) r.pc.addIceCandidate(d.c).catch(() => {}); else r.ice.push(d.c); }
    else if (d.k === 'stop') { r.over = true; r.wake?.(); r.pc.close(); runs.delete(rk); up(key, { st: '', err: 'Stopped by the other person.' }); }
    return;
  }
  const r = runs.get(key); if (!r || r.over) return;
  if (d.k === 'none') return r.fail('The sender has to open Blue Cench and choose the file again.');
  if (d.k === 'stop') return r.fail('The sender stopped it.');
  if (d.k === 'offer') {
    clearTimeout(r.t); r.pc?.close(); await r.q; r.got = r.wrote; r.set = false; const p = pcOf(await r.getIce(), r); r.who = who;
    r.t = setTimeout(() => r.ask(), 15000);
    p.onconnectionstatechange = () => { if (r.pc !== p || r.over) return; if (p.connectionState === 'connected') clearTimeout(r.t); if (p.connectionState === 'failed') { up(key, { st: 'wait' }); clearTimeout(r.t); r.t = setTimeout(() => r.ask(), 1500); } };
    p.ondatachannel = (e) => { const dc = (r.dc = e.channel); dc.binaryType = 'arraybuffer'; dc.onclose = () => { if (r.pc === p && !r.over && r.got < r.size) { up(key, { st: 'wait' }); clearTimeout(r.t); r.t = setTimeout(() => r.ask(), 1500); } };
      dc.onmessage = (m) => { if (r.over || r.pc !== p) return; const u = new Uint8Array(m.data); r.buf.push(u); r.n += u.length; r.got += u.length; if (r.got > r.size) return r.fail('The file changed while it was sent.'); if (r.got === r.size) flush(key, r, true); else if (r.n >= PART) flush(key, r); }; };
    await p.setRemoteDescription({ type: 'offer', sdp: String(d.sdp) }); r.set = true; for (const c of r.ice.splice(0)) p.addIceCandidate(c).catch(() => {}); await p.setLocalDescription(await p.createAnswer()); say({ k: 'answer', sdp: p.localDescription.sdp }); return;
  }
  if (d.k === 'ice') { if (r.set) r.pc.addIceCandidate(d.c).catch(() => {}); else r.ice.push(d.c); }
}
async function pump(f, r, dc, pc) {
  const step = Math.min(pc.sctp?.maxMessageSize || 65536, 262144), low = () => new Promise((ok) => { dc.onbufferedamountlow = ok; setTimeout(ok, 1000); });
  let off = r.ack, next = off < f.size ? f.slice(off, off + PART).arrayBuffer() : null;
  while (next) {
    const u = new Uint8Array(await next), at = off + u.length; next = at < f.size ? f.slice(at, at + PART).arrayBuffer() : null; next?.catch(() => {}); // read the next part while this one is sent
    for (let o = 0; o < u.length; o += step) { while (dc.bufferedAmount > 8 << 20 && dc.readyState === 'open') await low(); if (dc.readyState !== 'open') return; dc.send(u.subarray(o, o + step)); }
    off = at; while (off - r.ack > WINDOW && dc.readyState === 'open' && !r.over) await new Promise((ok) => { r.wake = ok; setTimeout(ok, 1000); });
  }
}
