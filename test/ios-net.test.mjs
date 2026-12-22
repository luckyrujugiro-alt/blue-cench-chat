// The iPhone app's own network code (C) and its page code, against the desktop app's and the Android app's.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn, execFileSync } from 'node:child_process'; import readline from 'node:readline';
import { Nearby } from '../client/src/nearby/engine.js'; import { Lan } from '../desktop/lan.mjs';
const U = (f) => new URL(f, import.meta.url).pathname, P = 47991, wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, w, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await wait(25); } throw new Error('timed out: ' + w); };
execFileSync('cc', ['-O1', '-g', '-fsanitize=address,undefined', '-Wall', '-Wextra', '-Werror', '-o', '/tmp/nethost', U('nethost.c'), U('../ios/net.c'), '-lpthread'], { stdio: 'inherit' });
const p = spawn('/tmp/nethost', [String(P), '127.0.0.2', '127.0.0.1'], { stdio: ['pipe', 'pipe', 'inherit'] }), out = (s) => p.stdin.write(s + '\n');
globalThis.window = { webkit: { messageHandlers: { bc: { postMessage: ({ id, m, a }) => (m === 'start' ? out(`${id} start`) : m === 'send' ? out(`${id} send ${a.conn} ${a.data}`) : out(`${id} ${m} ${a.data || a.addr || a.conn || ''}`)) } } } };
readline.createInterface({ input: p.stdout }).on('line', (s) => { const e = JSON.parse(s); if (e.r) window.bcnReply(e.r, e.v !== 0, e.v || 'That device did not answer.'); else window.bcnEvent(e); });
await import('../client/src/nearby/ios.js');
const dev = async (name, native) => { const st = new Map(), n = await new Nearby({ native, store: { get: async (k) => st.get(k), set: async (k, v) => void st.set(k, v) } }).init(); await n.setName(name); await n.start(); return n; };
test('an iPhone and a computer find each other, chat, and send files both ways', async () => {
  const subs = new Set(), lan = new Lan((e) => subs.forEach((f) => f(e)), { port: P, targets: [] }), native = { on: (f) => (subs.add(f), () => subs.delete(f)), call: async (m, a) => (m === 'start' ? { wifi: await lan.start(a) } : m === 'stop' ? lan.stop() : m === 'connect' ? lan.connect(a.addr) : m === 'send' ? lan.send(a.conn, a.data) : m === 'close' ? lan.close(a.conn) : 1) };
  const b = await dev('Laptop', native), a = await dev('iPhone ya Keza 📱', window.bcNative); assert.equal(a.state.wifi, true);
  await until(() => a.live(b.me.id) && b.live(a.me.id), 'found by themselves'); assert.equal(b.peers[a.me.id].name, 'iPhone ya Keza 📱'); a.ask(b.me.id); await until(() => b.peers[a.me.id].state === 'wants', 'asked'); b.ask(a.me.id); await until(() => a.peers[b.me.id].state === 'friend', 'friend');
  const f = new Blob(Array(50).fill(crypto.getRandomValues(new Uint8Array(60000)))), x = await a.send(b.me.id, { k: 'file', blob: f, f: { name: 'x' } }), y = await b.send(a.me.id, { k: 'file', blob: f, f: { name: 'y' } }); await until(() => x.st === 'got' && y.st === 'got', 'files', 40000);
  for (const [n, o] of [[a, b], [b, a]]) assert.equal(Buffer.compare(Buffer.from(await (await n.msgs(o.me.id)).find((m) => !m.mine).blob.arrayBuffer()), Buffer.from(await f.arrayBuffer())), 0);
  await assert.rejects(window.bcNative.call('connect', { addr: '127.0.0.1:9' }), /did not answer/); await a.stop(); await until(() => !b.live(a.me.id), 'left'); await a.start(); await until(() => b.live(a.me.id), 'back again'); b.stop(); a.stop(); await wait(300); p.stdin.end();
});
