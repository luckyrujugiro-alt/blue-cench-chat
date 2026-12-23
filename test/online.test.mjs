// The production set-up: moving accounts from the built-in database to a real PostgreSQL server. Needs PG_URL to an empty database.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
const A = 'http://127.0.0.1:3111', B = 'http://127.0.0.1:3112', PG = process.env.PG_URL, D = fs.mkdtempSync('/tmp/bc-online-'), F = '/tmp/move.bcbackup';
class U { constructor(b) { this.b = b; } async rpc(m, a = {}) { const r = await fetch(this.b + '/rpc/' + m, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blue-cench': '1', cookie: this.c || '' }, body: JSON.stringify(a) }); const s = r.headers.get('set-cookie'); if (s) this.c = s.split(';')[0]; const j = await r.json(); if (!j.ok) throw Object.assign(new Error(j.error.message), j.error); return j.data; } get(p) { return fetch(this.b + p, { headers: { cookie: this.c || '' } }); } }
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), crypto.randomBytes(2_500_000)]), hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
test('move a Blue Cench from a computer to a PostgreSQL server', async (t) => {
  const a = new U(A), b = new U(A), me = await a.rpc('signup', { username: 'cench', name: 'Lucky', password: 'my-password-1' }), k = await b.rpc('signup', { username: 'keza', name: "Kéza O'Neil \\ 🦁", password: 'my-password-2' }), kid = (k.me || k).id, mid = (me.me || me).id;
  await b.rpc('follow', { userId: mid }); const { id } = await a.rpc('openDm', { userId: kid }); for (let i = 0; i < 1200; i++) await a.rpc('send', { convId: id, text: i === 7 ? 'line\none "two" \\ \u2028 😎' : 'message ' + i });
  const up = await (await fetch(A + '/upload?kind=image&w=10&h=10', { method: 'POST', headers: { 'x-blue-cench': '1', cookie: a.c, 'content-type': 'image/png' }, body: png })).json(); await a.rpc('send', { convId: id, kind: 'image', media: { id: up.data.id } }); await a.rpc('send', { convId: id, kind: 'card', card: { type: 'poll', q: 'Go?', opts: ['Yes', 'No'] } });
  await assert.rejects(a.rpc('backupTicket', { password: 'wrong' })); await assert.rejects(b.rpc('backupTicket', { password: 'my-password-2' }));
  const { ticket } = await a.rpc('backupTicket', { password: 'my-password-1' }); assert.equal((await b.get('/backup?ticket=' + ticket)).status, 404); const { ticket: t2 } = await a.rpc('backupTicket', { password: 'my-password-1' });
  const r = await a.get('/backup?ticket=' + t2); assert.equal(r.status, 200); fs.writeFileSync(F, Buffer.from(await r.arrayBuffer())); assert.equal((await a.get('/backup?ticket=' + t2)).status, 404); const raw = fs.readFileSync(F); assert.ok(!raw.includes('message 5') && !raw.includes('cench"'));
  assert.ok(!fs.readdirSync('/tmp/bc-data-3111').some((f) => f.startsWith('backup-')), 'the work file is gone');
  const env = { ...process.env, DATABASE_URL: PG, DATA_DIR: D, SCRYPT_N: '1024' }, load = (f, pw) => spawnSync('node', ['server/restore.js', f], { env: { ...env, BACKUP_PASSWORD: pw }, encoding: 'utf8' });
  let x = load(F, 'nope'); assert.equal(x.status, 1); assert.match(x.stderr, /password is wrong/); const cut = Buffer.from(raw); cut[raw.length >> 1] ^= 1; fs.writeFileSync(F + '.bad', cut); x = load(F + '.bad', 'my-password-1'); assert.equal(x.status, 1);
  x = load(F, 'my-password-1'); assert.equal(x.status, 0, x.stderr); console.log(x.stdout.trim()); x = load(F, 'my-password-1'); assert.match(x.stderr, /already has accounts/);
  const srv = spawn('node', ['server/index.js'], { env: { ...env, HTTPS: '0', PORT: '3112', HOST: '127.0.0.1', NO_LIMITS: '1', PUBLIC_URL: '', CONTACT_EMAIL: 'hello@example.com', OWNER_NAME: 'Lucky' }, stdio: ['ignore', 'pipe', 'inherit'] }); t.after(() => srv.kill());
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break; } catch {} await new Promise((z) => setTimeout(z, 200)); }
  const n = new U(B); await n.rpc('login', { username: 'cench', password: 'my-password-1' }); const m = await n.rpc('messages', { convId: id }); assert.equal(m.items.length > 20, true); assert.equal(m.items.at(-1).data.type, 'poll'); assert.equal((await n.rpc('chatStats', { id, tz: 0 })).total, 1202);
  assert.equal(hash(Buffer.from(await (await n.get('/media/' + up.data.id)).arrayBuffer())), hash(png)); const u = await n.rpc('user', { username: 'cench' }); assert.deepEqual([u.followers, u.verified, u.founder], [1, 'gold', true]); assert.equal((await n.rpc('user', { username: 'keza' })).name, "Kéza O'Neil \\ 🦁");
  const s = await n.rpc('send', { convId: id, text: 'new home' }); assert.ok(s.id > m.items.at(-1).id); assert.equal((await n.rpc('adminHealth')).contact, true); assert.match((await n.rpc('adminStats')).health.database, /server/);
  for (const p of ['about', 'contact', 'privacy', 'terms', 'cookies']) { const h = await fetch(B + '/' + p), y = await h.text(); assert.equal(h.status, 200); assert.ok(!/undefined/.test(y) && y.includes('<h1>')); } assert.match(await (await fetch(B + '/contact')).text(), /hello@example\.com/); assert.equal((await fetch(B + '/ads.txt')).status, 404);
  await n.rpc('problem', { message: 'Broken <b>thing', detail: 'x' }); await n.rpc('problem', { message: 'Broken <b>thing', detail: 'y' }); const pr = (await n.rpc('adminHealth')).problems; assert.equal(pr.length, 1); assert.equal(pr[0].n, 2); await n.rpc('setAds', { on: false }); assert.equal((await n.rpc('adStats')).on, false); assert.equal(await n.rpc('ad'), null);
});
