// Runs the real Bluetooth helper with its radio replaced by local sockets (see btfake.c) and chats through it.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Nearby } from '../client/src/nearby/engine.js'; import { Bt } from '../desktop/bt.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, w, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await wait(25); } throw new Error('timed out: ' + w); };
async function dev(name, port) {
  fs.writeFileSync('/tmp/btb-' + port, `#!/bin/sh\nBTPORT=${port} LD_PRELOAD=/tmp/btfake.so exec /tmp/btb\n`, { mode: 0o755 });
  const subs = new Set(), bt = new Bt((e) => subs.forEach((f) => f(e)), '/tmp/btb-' + port), st = new Map();
  const n = await new Nearby({ native: { on: (f) => (subs.add(f), () => subs.delete(f)), call: async (m, a) => (m === 'start' ? bt.start() : m === 'stop' ? bt.stop() : m === 'connect' ? bt.connect(a.addr) : m === 'send' ? bt.send(a.conn, a.data) : m === 'close' ? bt.close(a.conn) : 1) }, store: { get: async (k) => st.get(k), set: async (k, v) => void st.set(k, v) } }).init();
  await n.setName(name); await n.start(); await until(() => bt.on, 'helper on'); return { n, bt, addr: '00:00:00:00:' + [port >> 8, port & 255].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(':') };
}
test('chat and a 3 MB file through the real helper', async () => {
  const A = await dev('Keza', 41001), B = await dev('Mira', 41002); await A.n.connect(B.addr); await until(() => A.n.live(B.n.me.id) && B.n.live(A.n.me.id), 'link'); assert.equal(A.n.live(B.n.me.id).via, 'bt');
  A.n.ask(B.n.me.id); await until(() => B.n.peers[A.n.me.id].state === 'wants', 'asked'); B.n.ask(A.n.me.id); await until(() => A.n.peers[B.n.me.id].state === 'friend', 'friend');
  const u = new Uint8Array(3e6).map((_, i) => (i * 7919) >> 3), m = await A.n.send(B.n.me.id, { k: 'file', blob: new Blob([u]), f: { name: 'a.bin' } }), t = await B.n.send(A.n.me.id, { x: 'both ways' }); await until(() => m.st === 'got' && t.st === 'got', 'delivered', 30000);
  assert.equal(Buffer.compare(Buffer.from(await (await B.n.msgs(A.n.me.id)).find((x) => x.k === 'file').blob.arrayBuffer()), Buffer.from(u)), 0);
  await assert.rejects(A.n.connect('00:00:00:00:00:09'), /did not answer/); B.bt.stop(); await until(() => !A.n.live(B.n.me.id), 'gone'); A.n.stop();
});
