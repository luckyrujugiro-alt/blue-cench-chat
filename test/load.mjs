// How much can one server take? N people connected at once, chatting in pairs. node test/load.mjs 1000 60
import WebSocket from 'ws';
const B = process.env.BASE || 'http://127.0.0.1:3111', N = +process.argv[2] || 500, SEC = +process.argv[3] || 30, RATE = +process.argv[4] || 100, U = [];
const rpc = async (u, m, a = {}) => { const r = await fetch(B + '/rpc/' + m, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blue-cench': '1', cookie: u.c || '' }, body: JSON.stringify(a) }), s = r.headers.get('set-cookie'); if (s) u.c = s.split(';')[0]; const j = await r.json(); if (!j.ok) throw new Error(m + ' ' + j.error.message); return j.data; };
const each = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await f(list[k], k); } })); };
const at = new Map(), late = []; let got = 0, bad = 0, tag = process.pid;
await each(Array.from({ length: N }), 20, async (_, k) => { const u = { k }; const r = await rpc(u, 'signup', { username: 'l' + tag + 'x' + k, name: 'Load ' + k, password: 'password-1', setupCode: 'abc123' }); u.id = (r.me || r).id; U[k] = u; });
await each(U, 50, (u) => new Promise((ok, no) => { u.ws = new WebSocket(B.replace('http', 'ws') + '/ws', { headers: { cookie: u.c } }); u.ws.on('error', no); u.ws.on('message', (d) => { const e = JSON.parse(d); if (e.t === 'hello') ok(); if (e.t === 'msg' && at.has(e.msg.text) && e.msg.from.id !== u.id) { late.push(performance.now() - at.get(e.msg.text)); got++; } }); }));
const pairs = []; await each(Array.from({ length: N / 2 | 0 }), 20, async (_, k) => { pairs.push([U[2 * k], (await rpc(U[2 * k], 'openDm', { userId: U[2 * k + 1].id })).id]); });
console.log(N, 'people connected. Sending', RATE, 'messages a second for', SEC, 'seconds'); const t0 = performance.now(), jobs = []; let n = 0;
while (performance.now() - t0 < SEC * 1000) { const due = Math.floor(((performance.now() - t0) / 1000) * RATE); while (n < due) { const [u, c] = pairs[n % pairs.length], x = 'm' + tag + '-' + n++; at.set(x, performance.now()); jobs.push(rpc(u, 'send', { convId: c, text: x }).catch(() => { bad++; })); } await new Promise((r) => setTimeout(r, 5)); }
await Promise.all(jobs); await new Promise((r) => setTimeout(r, 1500)); late.sort((a, b) => a - b); const p = (q) => Math.round(late[Math.floor(late.length * q)] || 0);
console.log(JSON.stringify({ people: N, sent: n, arrived: got, failed: bad, half_ms: p(0.5), p95_ms: p(0.95), slowest_ms: Math.round(late.at(-1) || 0) })); process.exit(got === n ? 0 : 1);
