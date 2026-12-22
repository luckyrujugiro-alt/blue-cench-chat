// The offline engine over real TCP links on this machine: four devices, no server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Nearby } from '../client/src/nearby/engine.js';
import { Lan } from '../desktop/lan.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await wait(25); } throw new Error('timed out: ' + what); }
const all = [];
async function device(name, { port = 0, store = new Map(), tap } = {}) {
  const subs = new Set(), lan = new Lan((e) => { if (tap) tap(e); for (const f of subs) f(e); }, port ? { port, targets: ['127.255.255.255'] } : { port: 0, targets: [] });
  const native = { on: (f) => (subs.add(f), () => subs.delete(f)), call: async (m, a) => (m === 'start' ? { wifi: await lan.start(a) } : m === 'stop' ? lan.stop() : m === 'connect' ? lan.connect(a.addr) : m === 'send' ? lan.send(a.conn, a.data) : m === 'close' ? lan.close(a.conn) : true) };
  const ev = [], n = await new Nearby({ native, store: { get: async (k) => store.get(k), set: async (k, v) => void store.set(k, structuredClone(v)) }, onEvent: (e) => ev.push(e) }).init();
  await n.setName(name); await n.start(); const d = { n, ev, lan, store, subs, addr: '127.0.0.1:' + lan.tcp.address().port }; all.push(d); return d;
}
const link = async (a, b) => { await a.n.connect(b.addr); await until(() => a.n.live(b.n.me.id) && b.n.live(a.n.me.id), 'link'); };
const friends = async (a, b) => { a.n.ask(b.n.me.id); await until(() => b.n.peers[a.n.me.id].state === 'wants', 'request'); b.n.ask(a.n.me.id); await until(() => a.n.peers[b.n.me.id].state === 'friend', 'accepted'); };
const texts = async (d, id) => (await d.n.msgs(id)).map((m) => m.x);
let A, B;
test('two devices link, agree to chat, and share a safety code', async () => {
  A = await device('Keza'); B = await device('Mira'); await link(A, B);
  assert.equal(A.n.peers[B.n.me.id].name, 'Mira'); assert.equal(await A.n.code(B.n.me.id), await B.n.code(A.n.me.id));
  await B.n.send(A.n.me.id, { x: 'too early' }); await wait(200); assert.deepEqual(await texts(A, B.n.me.id), []); // nothing arrives before both agree
  await friends(A, B); await until(async () => (await texts(A, B.n.me.id)).includes('too early'), 'waiting message sent after accepting');
});
test('messages are delivered, ticked and read', async () => {
  const m = await A.n.send(B.n.me.id, { x: 'Muraho 👋' }); await until(() => m.st === 'got', 'delivered'); assert.ok((await texts(B, A.n.me.id)).includes('Muraho 👋'));
  assert.equal(B.n.peers[A.n.me.id].unread, 1); B.n.read(A.n.me.id); await until(() => m.st === 'read', 'read'); A.n.type(B.n.me.id); await until(() => B.n.typing[A.n.me.id], 'typing');
  await B.n.react(A.n.me.id, m.id, '🔥'); await until(() => m.rx?.them === '🔥', 'reaction'); await A.n.remove(B.n.me.id, m.id, true); await until(async () => (await B.n.msgs(A.n.me.id)).find((x) => x.id === m.id)?.gone, 'deleted for both');
});
test('a 5 MB file arrives byte for byte while messages keep flowing', async () => {
  const u = new Uint8Array(5e6); for (let i = 0; i < u.length; i += 65536) crypto.getRandomValues(u.subarray(i, Math.min(u.length, i + 65536)));
  const m = await A.n.send(B.n.me.id, { k: 'file', blob: new Blob([u], { type: 'application/zip' }), f: { name: 'songs.zip' } }); await wait(30); const quick = await B.n.send(A.n.me.id, { x: 'while sending' }); await until(() => quick.st === 'got', 'text during a file');
  await until(() => m.st === 'got', 'file', 20000); const g = (await B.n.msgs(A.n.me.id)).find((x) => x.id === m.id); assert.equal(g.f.name, 'songs.zip'); assert.deepEqual(Buffer.compare(Buffer.from(await g.blob.arrayBuffer()), Buffer.from(u)), 0);
});
test('messages wait while apart and arrive once when near again, also after a restart', async () => {
  B.lan.stop(); await until(() => !A.n.live(B.n.me.id), 'apart'); await A.n.send(B.n.me.id, { x: 'when you are back' }); await wait(500);
  const id = B.n.me.id; B = await device('Mira', { store: B.store }); assert.equal(B.n.me.id, id); await link(B, A);
  await until(async () => (await texts(B, A.n.me.id)).includes('when you are back'), 'late message'); await wait(300); assert.equal((await texts(B, A.n.me.id)).filter((x) => x === 'when you are back').length, 1);
});
test('group messages hop through a device in the middle that cannot read them', async () => {
  const X = await device('Relay'), D = await device('Eric'); await link(D, A); await friends(D, A); const g = await A.n.newGroup('Hill Walkers', [B.n.me.id, D.n.me.id]);
  await until(() => B.n.groups[g.id] && D.n.groups[g.id], 'invited'); await link(A, X); await link(X, D);
  D.n.drop(D.n.live(A.n.me.id)); await until(() => !A.n.live(D.n.me.id), 'out of range'); // now A - X - D
  await A.n.send(g.id, { x: 'Meet at the tree' }); const m = await until(async () => (await D.n.msgs(g.id)).find((x) => x.x === 'Meet at the tree'), 'through the relay');
  assert.equal(m.by, 'Keza'); assert.equal(m.hop, 2); assert.equal(X.n.groups[g.id], undefined); const e = X.n.relay.find((e) => e.g === g.id); assert.ok(e && !atob(e.b).includes('Meet at')); await until(async () => (await texts(B, g.id)).includes('Meet at the tree'), 'direct member'); assert.equal((await texts(B, g.id)).length, 1);
  await D.n.send('all', { x: 'Hello everyone' }); await until(async () => (await texts(B, 'all')).includes('Hello everyone'), 'open room, 3 steps');
  const L = await device('Late'); await link(L, X); await until(async () => (await texts(L, 'all')).includes('Hello everyone'), 'someone who arrives later gets the last day');
  await assert.rejects(A.n.send(g.id, { k: 'image', blob: new Blob([new Uint8Array(300000)]) }), /Too big/);
});
test('strangers, impostors and eavesdroppers get nothing', async () => {
  const seen = [], S = await device('Spy', { tap: (e) => e.t === 'data' && seen.push(Buffer.from(e.data, 'base64')) }), V = await device('Vic'); await link(V, S);
  await V.n.send(S.n.me.id, { x: 'SECRETWORD' }); V.n.ask(S.n.me.id); await until(() => S.n.peers[V.n.me.id].state === 'wants', 'asked'); S.n.ask(V.n.me.id); await until(async () => (await texts(S, V.n.me.id)).includes('SECRETWORD'), 'sent'); assert.ok(!Buffer.concat(seen).includes('SECRETWORD')); // never in clear on the wire
  // a changed frame ends the link
  const l = V.n.live(S.n.me.id); await V.lan.send(l.conn, Buffer.from([0, 0, 0, 20, ...Array(20).fill(7)]).toString('base64')); await until(() => !S.n.live(V.n.me.id), 'tampering closes the link');
  // someone who copies Vic's public key but not the secret one never becomes a peer
  const F = await device('Fake'); F.n.me = { ...F.n.me, ap: V.n.me.ap }; await F.n.connect(S.addr); await wait(500); assert.ok(!S.n.live(V.n.me.id));
  // a forged group message is dropped
  await link(F, A).catch(() => {}); const before = (await A.n.msgs('all')).length, body = JSON.stringify({ n: 'Keza', g: V.n.me.sp, k: 'text', x: 'forged' }); await A.n.relayed({ id: 'forged123456', g: 'all', at: Date.now(), hop: 0, b: btoa(JSON.stringify({ body, sig: btoa('x'.repeat(64)) })) }, {}); assert.equal((await A.n.msgs('all')).length, before);
  // blocked people cannot link
  S.n.block(V.n.me.id); await V.n.connect(S.addr); await wait(400); assert.ok(!V.n.live(S.n.me.id));
});
test('devices on the same network find each other by themselves', async () => {
  const p = 47999, P = await device('Phone', { port: p }), Q = await device('Laptop', { port: p }); await until(() => P.n.live(Q.n.me.id) && Q.n.live(P.n.me.id), 'discovery', 9000); await wait(600); assert.equal([...P.n.links.values()].filter((l) => l.peer).length, 1);
});
test.after(() => { for (const d of all) d.n.stop(); setTimeout(() => process.exit(), 300).unref(); });
