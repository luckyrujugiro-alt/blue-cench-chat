import { playCard, readCard } from '../../../server/rpc/cards-core.js';
// Offline chat between devices. This file holds the whole protocol; the app around it only moves raw bytes over
// Bluetooth or Wi-Fi. It uses the platform's own cryptography (WebCrypto), and no server takes part.
//
// Link:   every frame is a 4-byte length and a payload. The first frame of each side is a hello with its name, its
//         permanent public key and a key made for this link only. Three key agreements (Noise style: ee, se, es) give
//         two AES-256-GCM keys, one for each direction, with a counter as nonce. A wrong or replayed frame ends the link.
// People: a device is known by the fingerprint of its permanent key. Nothing is delivered until both sides agreed to chat.
// Groups: messages are sealed with the group's key and signed by the writer, then passed from device to device
//         (up to 6 steps, kept for a day), so they reach people who are not in range of the writer.
const C = globalThis.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const cat = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { r.set(x, o); o += x.length; } return r; };
const sha = async (u) => new Uint8Array(await C.digest('SHA-256', u)), hex = (u) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
const EC = { name: 'ECDH', namedCurve: 'P-256' }, DS = { name: 'ECDSA', namedCurve: 'P-256' }, SG = { name: 'ECDSA', hash: 'SHA-256' };
const pubDH = (raw) => C.importKey('raw', raw, EC, true, []), dh = async (priv, pub) => new Uint8Array(await C.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
export const newId = () => { const r = crypto.getRandomValues(new Uint8Array(9)); return b64(r).replace(/\+/g, '-').replace(/\//g, '_'); }; // 12 characters
const RANK = { wifi: 0, direct: 1 }, MAXF = 1 << 20, CHUNK = 24000, DAY = 864e5, HOPS = 6;
export const MAXFILE = 60 * 1024 * 1024, MAXGROUP = 160 * 1024;
const nonce = (n) => { const u = new Uint8Array(12); new DataView(u.buffer).setBigUint64(4, BigInt(n)); return u; };
const str = (v, n) => String(v ?? '').slice(0, n), num = (v, hi = 1e15) => Math.min(hi, Math.max(0, Number(v) || 0));

const unpack = (x) => { try { return readCard(JSON.parse(x)); } catch { return null; } };
export class Nearby {
  constructor({ native, store, onChange = () => {}, onEvent = () => {} }) { Object.assign(this, { native, store, onChange, onEvent, links: new Map(), found: new Map(), servers: new Map(), peers: {}, groups: {}, relay: [], seen: new Set(), files: new Map(), typing: {}, state: {}, sending: {} }); }
  // ---------- start ----------
  async init() {
    let me = await this.store.get('me');
    if (!me) {
      const a = await C.generateKey(EC, true, ['deriveBits']), s = await C.generateKey(DS, true, ['sign', 'verify']), x = (k) => C.exportKey('jwk', k);
      me = { name: '', a: await x(a.privateKey), ap: b64(new Uint8Array(await C.exportKey('raw', a.publicKey))), s: await x(s.privateKey), sp: b64(new Uint8Array(await C.exportKey('raw', s.publicKey))) };
      me.id = hex(await sha(unb64(me.ap))).slice(0, 24); me.sid = hex(await sha(unb64(me.sp))).slice(0, 24); await this.store.set('me', me);
    }
    this.me = me; this.ka = await C.importKey('jwk', me.a, EC, false, ['deriveBits']); this.ks = await C.importKey('jwk', me.s, DS, false, ['sign']);
    this.peers = (await this.store.get('peers')) || {}; this.groups = (await this.store.get('groups')) || { all: { id: 'all', name: 'Everyone nearby', open: true, unread: 0, at: 0 } };
    this.relay = ((await this.store.get('relay')) || []).filter((e) => e.at > Date.now() - DAY); for (const e of this.relay) this.seen.add(e.id);
    this.off = this.native.on((e) => this.native_(e));
    return this;
  }
  setFace(u, p) { this.me.user = str(u, 30); this.me.face = str(p, 9000); for (const l of this.links.values()) if (l.peer) this.put(l, this.card()); return this.store.set('me', this.me); }
  card() { return { t: 'who', u: this.me.user || '', p: this.me.face || '' }; }
  setName(n) { this.me.name = str(n, 40).trim(); return this.store.set('me', this.me); }
  async start() { this.on = true; this.state = { ...this.state, ...(await this.native.call('start', { name: this.me.name, id: this.me.id })) }; this.onChange(); clearInterval(this.timer); this.timer = setInterval(() => this.again(), 25000); this.again(); }
  async stop() { this.on = false; clearInterval(this.timer); await this.native.call('stop').catch(() => {}); for (const l of [...this.links.values()]) this.drop(l); this.found.clear(); this.onChange(); }
  async scan() { if (this.scanning) return; this.scanning = true; this.onChange(); try { await this.native.call('scan'); } finally { this.scanning = false; this.onChange(); } }
  again() { // look for friends that were reached over Bluetooth before
    for (const p of Object.values(this.peers)) if (p.state === 'friend' && p.bt && !this.live(p.id)) this.connect(p.bt).catch(() => {});
    for (const l of this.links.values()) if (l.peer && Date.now() - l.heard > 70000) this.drop(l); else if (l.peer) this.put(l, { t: 'hi' });
  }
  save(k) { clearTimeout(this['t_' + k]); this['t_' + k] = setTimeout(() => this.store.set(k, this[k]), 250); }
  live(id) { return [...this.links.values()].filter((l) => l.peer === id).sort((a, b) => (RANK[a.via] ?? 2) - (RANK[b.via] ?? 2))[0]; }
  connect(addr) { const o = [...this.links.values()].find((l) => l.addr === addr); if (o) return Promise.resolve(); return this.native.call('connect', { addr }); }

  // ---------- what the device tells us ----------
  native_(e) {
    if (e.t === 'state') { this.state = { ...this.state, ...e }; this.onChange(); }
    else if (e.t === 'server') { this.servers.set(e.url, { ...e, at: Date.now() }); this.onChange(); }
    else if (e.t === 'found') {
      if (e.id === this.me.id) return;
      this.found.set(e.addr, { ...e, at: Date.now() }); this.onChange();
      // On the same Wi-Fi the device with the smaller number calls the other one, so there is one link and not two.
      if (this.on && (e.via === 'wifi' || e.via === 'direct') && e.id && this.me.id < e.id && !this.live(e.id) && !(this.trying ||= {})[e.addr] && this.peers[e.id]?.state !== 'blocked') { this.trying[e.addr] = 1; this.connect(e.addr).catch(() => {}).finally(() => setTimeout(() => delete this.trying[e.addr], 4000)); }
    }
    else if (e.t === 'open') { const l = { conn: e.conn, addr: e.addr, via: e.via, out: !!e.out, buf: new Uint8Array(0), rx: 0, tx: 0, q: Promise.resolve(), iq: Promise.resolve(), heard: Date.now() }; this.links.set(e.conn, l); l.q = this.hello(l); l.timer = setTimeout(() => !l.peer && this.drop(l), 15000); }
    else if (e.t === 'data') { const l = this.links.get(e.conn); if (l) l.iq = l.iq.then(() => this.feed(l, unb64(e.data))).catch(() => this.drop(l)); }
    else if (e.t === 'closed') { const l = this.links.get(e.conn); if (l) this.drop(l, true); }
  }
  raw(l, u) { const h = new Uint8Array(4); new DataView(h.buffer).setUint32(0, u.length); return this.native.call('send', { conn: l.conn, data: b64(cat(h, u)) }); }
  async hello(l) { const e = await C.generateKey(EC, false, ['deriveBits']); l.e = e.privateKey; l.mine = enc.encode(JSON.stringify({ v: 1, n: this.me.name, s: this.me.ap, g: this.me.sp, e: b64(new Uint8Array(await C.exportKey('raw', e.publicKey))) })); await this.raw(l, l.mine); }
  async feed(l, u) {
    l.buf = l.buf.length ? cat(l.buf, u) : u;
    while (l.buf.length >= 4) {
      const n = new DataView(l.buf.buffer, l.buf.byteOffset).getUint32(0); if (n > MAXF || !n) throw new Error('frame');
      if (l.buf.length < 4 + n) return;
      const f = l.buf.slice(4, 4 + n); l.buf = l.buf.slice(4 + n);
      if (!l.kin) await this.shake(l, f); else await this.inner(l, new Uint8Array(await C.decrypt({ name: 'AES-GCM', iv: nonce(l.rx++) }, l.kin, f)));
      if (l.dead) return;
    }
  }
  async shake(l, f) {
    const h = JSON.parse(dec.decode(f)); if (h.v !== 1) throw new Error('version');
    await l.q; const S = await pubDH(unb64(h.s)), E = await pubDH(unb64(h.e)), id = hex(await sha(unb64(h.s))).slice(0, 24);
    if (id === this.me.id || this.peers[id]?.state === 'blocked') throw new Error('no');
    const ee = await dh(l.e, E), my = await dh(this.ka, E), th = await dh(l.e, S), salt = await sha(l.out ? cat(l.mine, f) : cat(f, l.mine));
    const base = await C.importKey('raw', l.out ? cat(ee, my, th) : cat(ee, th, my), 'HKDF', false, ['deriveBits']), k = new Uint8Array(await C.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('blue-cench-nearby-1') }, base, 512));
    const key = (u, w) => C.importKey('raw', u, 'AES-GCM', false, [w]);
    l.kout = await key(l.out ? k.slice(0, 32) : k.slice(32), 'encrypt'); l.kin = await key(l.out ? k.slice(32) : k.slice(0, 32), 'decrypt');
    l.who = { id, name: str(h.n, 40) || 'Someone', key: h.s, sign: h.g }; this.put(l, { t: 'ok' }); // the link counts only when the other side proves it has the same keys
  }
  ready(l) {
    const { id, name, key, sign } = l.who, old = this.peers[id]; clearTimeout(l.timer); l.peer = id; l.e = null;
    this.peers[id] = { state: 'new', unread: 0, at: 0, last: '', ...old, id, name, key, sign, seen: Date.now(), ...(l.via === 'bt' && l.out ? { bt: l.addr } : {}) }; this.save('peers');
    if (this.peers[id].state === 'asked') this.put(l, { t: 'req' });
    if (this.peers[id].state === 'friend') { this.put(l, { t: 'req' }); this.flush(id); }
    this.put(l, this.card()); this.put(l, { t: 'have', ids: this.relay.slice(-200).map((e) => e.id) }); this.onChange();
  }
  drop(l, gone) { if (l.dead) return; l.dead = true; clearTimeout(l.timer); this.links.delete(l.conn); if (!gone) this.native.call('close', { conn: l.conn }).catch(() => {}); if (l.peer && this.peers[l.peer]) { this.peers[l.peer].seen = Date.now(); this.save('peers'); if (!this.live(l.peer)) this.onEvent({ t: 'gone', peer: l.peer }); } this.onChange(); }
  // Everything after the hello goes through here, one after the other, so the counters match on both sides.
  seal(l, u) { return (l.q = l.q.then(async () => { if (l.dead) throw new Error('closed'); await this.raw(l, new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv: nonce(l.tx++) }, l.kout, u))); }).catch((e) => { this.drop(l); throw e; })); }
  put(l, o) { return this.seal(l, cat(new Uint8Array([0]), enc.encode(JSON.stringify(o)))).then(() => true, () => false); }
  tell(id, o) { const l = this.live(id); return l ? this.put(l, o) : Promise.resolve(false); }

  // ---------- messages from the other side ----------
  async inner(l, u) {
    l.heard = Date.now();
    if (u[0] === 1) return this.chunk(l, u);
    const o = JSON.parse(dec.decode(u.subarray(1)));
    if (!l.peer) { if (o.t !== 'ok') throw new Error('proof'); return this.ready(l); }
    const p = this.peers[l.peer]; if (!p) return;
    if (o.t === 'req') { if (p.state === 'asked' || p.state === 'friend') { const was = p.state; p.state = 'friend'; if (was === 'asked') { this.put(l, { t: 'yes' }); this.onEvent({ t: 'friend', peer: p.id }); this.flush(p.id); } } else if (p.state === 'new') { p.state = 'wants'; this.onEvent({ t: 'request', peer: p.id }); } this.save('peers'); return this.onChange(); }
    if (o.t === 'yes') { if (p.state === 'asked') { p.state = 'friend'; this.save('peers'); this.onEvent({ t: 'friend', peer: p.id }); this.flush(p.id); this.onChange(); } return; }
    if (o.t === 'no') { if (p.state === 'asked') { p.state = 'new'; this.save('peers'); this.onEvent({ t: 'declined', peer: p.id }); this.onChange(); } return; }
    if (o.t === 'have') { const has = new Set(Array.isArray(o.ids) ? o.ids : []); for (const e of this.relay.filter((e) => !has.has(e.id) && e.at > Date.now() - DAY).slice(-100)) this.put(l, { t: 'r', ...e }); return; }
    if (o.t === 'r') return this.relayed(o, l);
    if (o.t === 'who') { p.user = /^[a-z0-9._]{3,30}$/.test(o.u) ? o.u : ''; p.face = /^(e:g\d{1,2}:.{1,16}|data:image\/jpeg;base64,[\w+/=]+)$/u.test(o.p) && o.p.length <= 9000 ? o.p : ''; this.save('peers'); return this.onChange(); }
    if (p.state !== 'friend') return;
    if (o.t === 'typ') { this.typing[p.id] = Date.now(); this.onChange(); setTimeout(() => this.onChange(), 4100); }
    else if (o.t === 'ack' || o.t === 'read') { const ms = await this.msgs(p.id); let ch; for (const m of ms) if (m.mine && (o.t === 'ack' ? m.id === o.id : m.st !== 'wait' && m.st !== 'read' && m.at <= num(o.at))) { const st = o.t === 'ack' ? (m.st === 'read' ? 'read' : 'got') : 'read'; if (m.st !== st) { m.st = st; ch = 1; } } if (ch) this.keep(p.id); }
    else if (o.t === 'del') { const ms = await this.msgs(p.id), m = ms.find((x) => x.id === o.id && !x.mine); if (m) { m.gone = true; delete m.blob; m.x = ''; this.keep(p.id); } }
    else if (o.t === 'rx') { const m = (await this.msgs(p.id)).find((x) => x.id === o.id); if (m) { m.rx = { ...m.rx, them: str(o.e, 12) }; this.keep(p.id); } }
    else if (o.t === 'm') {
      const ms = await this.msgs(p.id), id = str(o.id, 24); if (!id) return;
      const m = { id, k: ['text', 'image', 'voice', 'video', 'file', 'drop', 'card'].includes(o.k) ? o.k : 'text', x: str(o.x, 4000), at: Math.min(num(o.at), Date.now()) || Date.now(), re: o.re ? { x: str(o.re.x, 120), mine: !o.re.mine } : undefined };
      const have = ms.find((x) => x.id === id); if (have) return this.put(l, { t: 'ack', id });
      if (o.k === 'drop') m.f = { name: str(o.f?.name, 160).replace(/[\\/:*?"<>|]/g, '_') || 'file', mime: str(o.f?.mime, 80), size: num(o.f?.size, 2 ** 40) };
      else if (o.f) { const size = num(o.f.size); if (!size || size > MAXFILE) return; m.f = { name: str(o.f.name, 120) || 'file', mime: str(o.f.mime, 80), size, dur: num(o.f.dur, 36000), w: num(o.f.w, 20000), h: num(o.f.h, 20000), peaks: Array.isArray(o.f.peaks) ? o.f.peaks.slice(0, 64).map((x) => num(x, 100)) : undefined }; this.files.set(p.id + id, { m, parts: [], got: 0, l }); return this.onChange(); }
      if (m.k === 'card') { m.c = unpack(o.x); if (!m.c) return; m.x = ''; }
      this.typing[p.id] = 0; this.put(l, { t: 'ack', id }); await this.add(p.id, m);
    }
    else if (o.t === 'mv') { const m = (await this.msgs(p.id)).find((x) => x.id === o.id && x.c); if (m) try { playCard(m.c, p.id, p.name, o.v); this.keep(p.id); } catch { /* not allowed by the rules */ } }
    else if (o.t === 'gi' && o.g) { const g = { id: str(o.g.id, 24), name: str(o.g.name, 60) || 'Group', key: str(o.g.key, 64) }; if (!g.id || g.id === 'all' || unb64(g.key).length !== 32) return; if (!this.groups[g.id]) { this.groups[g.id] = { ...g, by: p.name, unread: 0, at: Date.now(), last: p.name + ' added you' }; this.save('groups'); this.onEvent({ t: 'group', group: g.id }); for (const e of this.relay.filter((e) => e.g === g.id)) await this.open_(e); this.onChange(); } }
    else if (o.t === 'c') this.onEvent({ t: 'call', peer: p.id, m: o.m });
    else if (o.t === 'd') this.onEvent({ t: 'drop', peer: p.id, id: str(o.id, 24), m: o.m });
  }
  async chunk(l, u) {
    const id = dec.decode(u.subarray(1, 13)), k = l.peer + id, f = this.files.get(k); if (!f || f.l !== l) return;
    const d = u.slice(13); f.parts.push(d); f.got += d.length; if (f.got > f.m.f.size) { this.files.delete(k); return; }
    if (f.got === f.m.f.size) { this.files.delete(k); f.m.blob = new Blob(f.parts, { type: f.m.f.mime }); this.put(l, { t: 'ack', id }); await this.add(l.peer, f.m); } else if (f.parts.length % 8 === 0) this.onChange();
  }
  incoming(id) { return [...this.files.entries()].filter(([k, f]) => k.startsWith(id) && !f.l.dead).map(([, f]) => ({ ...f.m, part: f.got / f.m.f.size })); }

  // ---------- chats kept on this device ----------
  async msgs(id) { return ((this.box ||= {})[id] ||= (await this.store.get('m:' + id)) || []); }
  keep(id) { clearTimeout((this.kt ||= {})[id]); this.kt[id] = setTimeout(() => this.store.set('m:' + id, this.box[id].slice(-1500)), 200); this.onChange(); }
  async add(id, m) {
    const ms = await this.msgs(id), t = this.peers[id] || this.groups[id]; if (!t || ms.some((x) => x.id === m.id)) return;
    ms.push(m); t.at = Date.now(); t.last = m.x || { image: 'Photo', voice: 'Voice note', video: 'Video', file: 'File', drop: 'Large file', card: 'Poll, list or game' }[m.k] || ''; if (!m.mine) t.unread = (t.unread || 0) + 1;
    this.save(this.peers[id] ? 'peers' : 'groups'); this.keep(id); if (!m.mine) this.onEvent({ t: 'msg', chat: id, m, name: t.name });
  }
  read(id) { const t = this.peers[id] || this.groups[id]; if (!t?.unread) return; t.unread = 0; this.save(this.peers[id] ? 'peers' : 'groups'); if (this.peers[id]) this.msgs(id).then((ms) => this.tell(id, { t: 'read', at: Math.max(0, ...ms.filter((m) => !m.mine).map((m) => m.at)) || Date.now() })); this.onChange(); }
  ask(id) { const p = this.peers[id]; p.state = p.state === 'wants' ? 'friend' : 'asked'; this.save('peers'); this.tell(id, { t: p.state === 'friend' ? 'yes' : 'req' }); if (p.state === 'friend') this.flush(id); this.onChange(); }
  decline(id) { this.peers[id].state = 'new'; this.tell(id, { t: 'no' }); this.save('peers'); this.onChange(); }
  block(id, on = true) { this.peers[id].state = on ? 'blocked' : 'new'; this.save('peers'); if (on) for (const l of [...this.links.values()]) if (l.peer === id) this.drop(l); this.onChange(); }
  star(id) { this.peers[id].star = !this.peers[id].star; this.save('peers'); this.onChange(); }
  async clear(id) { this.box[id] = []; this.keep(id); const t = this.peers[id] || this.groups[id]; t.last = ''; this.save('peers'); this.save('groups'); }
  async code(id) { const p = this.peers[id], h = await sha(cat(...[unb64(this.me.ap), unb64(p.key)].sort((a, b) => (hex(a) < hex(b) ? -1 : 1)))); let s = ''; for (let i = 0; i < 6; i++) s += String(((h[i * 4] << 24 | h[i * 4 + 1] << 16 | h[i * 4 + 2] << 8 | h[i * 4 + 3]) >>> 0) % 100000).padStart(5, '0') + ' '; return s.trim(); }

  // ---------- sending ----------
  // A vote or a move. Both devices follow the same rules, so both show the same board.
  async play(id, mid, v) { const m = (await this.msgs(id)).find((x) => x.id === mid); if (!m?.c || this.groups[id]) return; if (!this.live(id)) throw new Error('They are out of range. You can play when both devices are near.'); if (m.mine && m.st === 'wait') throw new Error('This is not delivered yet.'); playCard(m.c, this.me.id, this.me.name, v); this.tell(id, { t: 'mv', id: mid, v }); this.keep(id); }
  async send(id, { k = 'text', x = '', blob, f, re, c }) {
    if (this.groups[id]) return this.shout(id, { k, x: c ? JSON.stringify(c) : x, blob, f });
    if (blob && blob.size > MAXFILE) throw new Error('Files up to 60 MB can be sent nearby.');
    const m = { id: newId(), k, x: str(x, 4000), at: Date.now(), mine: true, st: 'wait', re, ...(c ? { c: JSON.parse(JSON.stringify(c)), c0: JSON.stringify(c) } : {}), ...(blob ? { blob, f: { ...f, size: blob.size, mime: blob.type || 'application/octet-stream' } } : k === 'drop' ? { f } : {}) };
    await this.add(id, m); this.flush(id); return m;
  }
  // Sends what is waiting, oldest first. If the link breaks, the rest goes out the next time both are near.
  async flush(id) {
    if (this.sending[id]) { this.sending[id] = 2; return; } this.sending[id] = 1;
    try {
      for (const m of (await this.msgs(id)).filter((m) => m.mine && m.st === 'wait')) {
        const l = this.live(id); if (!l || this.peers[id]?.state !== 'friend') break;
        if (!(await this.put(l, { t: 'm', id: m.id, k: m.k, x: m.c0 || m.x, at: m.at, f: m.f, re: m.re }))) break;
        if (m.blob) { const head = cat(new Uint8Array([1]), enc.encode(m.id)); let ok = true; for (let o = 0; o < m.blob.size && ok; o += CHUNK) { ok = await this.seal(l, cat(head, new Uint8Array(await m.blob.slice(o, o + CHUNK).arrayBuffer()))).then(() => true, () => false); m.part = Math.min(1, (o + CHUNK) / m.blob.size); this.onChange(); } delete m.part; if (!ok) break; }
        if (m.st === 'wait') m.st = 'sent'; this.keep(id); const t = m.id; setTimeout(() => { const x = this.box[id].find((y) => y.id === t); if (x && x.st === 'sent') { x.st = 'wait'; this.flush(id); } }, 20000 + (m.f?.size || 0) / 20);
      }
    } finally { const more = this.sending[id] === 2; this.sending[id] = 0; if (more) this.flush(id); }
  }
  type(id) { this.tell(id, { t: 'typ' }); }
  async react(id, mid, e) { const m = (await this.msgs(id)).find((x) => x.id === mid); if (!m || this.groups[id]) return; const v = m.rx?.me === e ? '' : e; m.rx = { ...m.rx, me: v }; this.tell(id, { t: 'rx', id: mid, e: v }); this.keep(id); }
  async remove(id, mid, all) { const ms = await this.msgs(id), i = ms.findIndex((m) => m.id === mid); if (i < 0) return; if (all && this.peers[id]) this.tell(id, { t: 'del', id: mid }); ms.splice(i, 1); this.keep(id); }

  // ---------- groups: passed on from device to device ----------
  async newGroup(name, ids) { const g = { id: newId(), name: str(name, 60).trim() || 'Group', key: b64(crypto.getRandomValues(new Uint8Array(32))), unread: 0, at: Date.now(), last: 'You created the group' }; this.groups[g.id] = g; this.save('groups'); for (const id of ids) this.invite(g.id, id); this.onChange(); return g; }
  invite(gid, id) { const g = this.groups[gid]; return this.tell(id, { t: 'gi', g: { id: g.id, name: g.name, key: g.key } }); }
  leave(gid) { delete this.groups[gid]; this.save('groups'); this.onChange(); }
  async shout(gid, { k, x, blob, f }) {
    const g = this.groups[gid]; if (blob && blob.size > MAXGROUP) throw new Error('Too big for a nearby group. Send it to one person instead.');
    const at = Date.now(), id = newId(), o = { n: this.me.name, g: this.me.sp, k, x: str(x, 4000), ...(blob ? { f: { ...f, size: blob.size, mime: blob.type }, d: b64(new Uint8Array(await blob.arrayBuffer())) } : {}) }, body = JSON.stringify(o);
    const sig = b64(new Uint8Array(await C.sign(SG, this.ks, enc.encode(gid + '|' + id + '|' + at + '|' + body)))), plain = enc.encode(JSON.stringify({ body, sig }));
    const e = { id, g: gid, at, hop: 0, b: b64(g.open ? plain : await this.gseal(g, plain)) };
    this.pass(e); await this.add(gid, { id, k, ...(k === 'card' ? { c: unpack(o.x) } : {}), x: k === 'card' ? '' : o.x, at, mine: true, st: this.links.size ? 'sent' : 'wait', ...(blob ? { blob, f: o.f } : {}) });
  }
  async gseal(g, u) { const iv = crypto.getRandomValues(new Uint8Array(12)), key = await C.importKey('raw', unb64(g.key), 'AES-GCM', false, ['encrypt']); return cat(iv, new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(g.id) }, key, u))); }
  pass(e, from) { this.seen.add(e.id); this.relay.push(e); this.relay = this.relay.filter((x) => x.at > Date.now() - DAY).slice(-300); this.save('relay'); const done = new Set([from?.peer]); for (const l of this.links.values()) if (l.peer && !done.has(l.peer) && this.live(l.peer) === l) this.put(l, { t: 'r', ...e }); }
  async relayed(o, l) {
    const e = { id: str(o.id, 24), g: str(o.g, 24), at: num(o.at), hop: num(o.hop, 99) + 1, b: str(o.b, 400000) };
    if (!e.id || this.seen.has(e.id) || e.at < Date.now() - DAY || e.at > Date.now() + 36e5) return;
    const t = Date.now(); l.rt = (l.rt || []).filter((x) => x > t - 10000); if (l.rt.length > 150) return; l.rt.push(t); // one device cannot flood the others
    this.seen.add(e.id); await this.open_(e); if (e.hop < HOPS) this.pass(e, l);
  }
  async open_(e) {
    const g = this.groups[e.g]; if (!g) return; // not our group: we only pass it on, sealed
    try {
      let u = unb64(e.b); if (!g.open) u = new Uint8Array(await C.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: enc.encode(g.id) }, await C.importKey('raw', unb64(g.key), 'AES-GCM', false, ['decrypt']), u.slice(12)));
      const { body, sig } = JSON.parse(dec.decode(u)), o = JSON.parse(body), key = unb64(o.g);
      if (!(await C.verify(SG, await C.importKey('raw', key, DS, false, ['verify']), unb64(sig), enc.encode(e.g + '|' + e.id + '|' + e.at + '|' + body)))) return;
      const sid = hex(await sha(key)).slice(0, 24); if (sid === this.me.sid || Object.values(this.peers).some((p) => p.sign === o.g && p.state === 'blocked')) return;
      const data = o.d ? unb64(o.d) : null; if (data && data.length > MAXGROUP) return;
      const card = o.k === 'card' ? unpack(o.x) : null; if (o.k === 'card' && !card) return;
      await this.add(e.g, { id: e.id, k: ['text', 'image', 'voice', 'card', 'sos'].includes(o.k) ? o.k : 'text', ...(card ? { c: card } : {}), x: card ? '' : str(o.x, 4000), at: e.at, by: str(o.n, 40) || 'Someone', sid, hop: e.hop, ...(data ? { blob: new Blob([data], { type: str(o.f?.mime, 80) }), f: { ...o.f, peaks: Array.isArray(o.f?.peaks) ? o.f.peaks.slice(0, 64).map((x) => num(x, 100)) : undefined } } : {}) });
    } catch { /* broken or forged: ignore it */ }
  }
}
