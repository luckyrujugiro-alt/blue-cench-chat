// Two app servers, one database, one Redis: a message sent through the first must arrive live on the second.
import WebSocket from 'ws';
const [A, B] = ['http://127.0.0.1:3111', 'http://127.0.0.1:3112'];
const rpc = async (base, m, a, c) => { const r = await fetch(base + '/rpc/' + m, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blue-cench': '1', cookie: c || '' }, body: JSON.stringify(a) }); return { c: r.headers.get('set-cookie')?.split(';')[0], ...(await r.json()) }; };
const x = await rpc(A, 'signup', { username: 'one' + Date.now() % 1e6, password: 'password1' }), y = await rpc(B, 'signup', { username: 'two' + Date.now() % 1e6, password: 'password1' });
const ws = new WebSocket(B.replace('http', 'ws') + '/ws', { headers: { cookie: y.c } });
await new Promise((r) => ws.once('message', r));
const got = new Promise((ok, no) => { ws.on('message', (d) => { const e = JSON.parse(d); if (e.t === 'msg') ok(e.msg.text); }); setTimeout(() => no(new Error('nothing arrived')), 4000); });
await rpc(A, 'send', { userId: y.data.me.id, text: 'across servers' }, x.c);
console.log('second server received:', await got); process.exit(0);
