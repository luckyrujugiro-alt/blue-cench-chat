// A free host wipes its disk at every restart: accounts and photos must come back from the database. Needs PG_URL to an empty database with a "?" setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
const B = 'http://127.0.0.1:3111', PG = process.env.PG_URL, PG2 = process.env.PG_URL2, F = '/tmp/free.bcbackup', D = '/tmp/bc-data-3111/media';
// Old connections to the stopped server are let go before the next step.
const calm = async () => { for (let i = 0; i < 20; i++) await fetch(B + '/health').then((r) => r.text(), () => 0); };
const up = async (db, ...x) => execFileSync('bash', ['test/restart.sh', 'DATABASE_URL=' + db + '?sslmode=disable&channel_binding=prefer', 'MEDIA_STORE=db', 'SAVE_HOURS=1', 'DB_POOL=5', 'SETUP_CODE=abc123', 'RENDER_EXTERNAL_URL=https://x.onrender.com', ...x], { stdio: 'inherit' }) || (await calm());
let c = '';
const rpc = async (m, a = {}) => { const r = await fetch(B + '/rpc/' + m, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blue-cench': '1', cookie: c }, body: JSON.stringify(a) }), s = r.headers.get('set-cookie'); if (s) c = s.split(';')[0]; const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error?.message || JSON.stringify(j)), { status: r.status }); return j.data ?? j; };
const put = (b) => fetch(B + '/upload?kind=image&w=9&h=9', { method: 'POST', headers: { 'x-blue-cench': '1', cookie: c, 'content-type': 'image/png' }, body: b });
const get = async (id, h = {}) => { const r = await fetch(B + '/media/' + id, { headers: { cookie: c, ...h } }); return [r.status, Buffer.from(await r.arrayBuffer())]; };
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), crypto.randomBytes(1_700_000)]);
test('free host', async () => {
  await up(PG); await rpc('signup', { username: 'cench', name: 'Lucky', password: 'my-password-1' });
  const id = (await (await put(png)).json()).data.id; await rpc('createPost', { caption: 'hi', media: [{ id }] }).catch(async () => rpc('post', { caption: 'hi', media: [{ id }] }));
  await up(PG); assert.equal(fs.readdirSync(D).length, 0, 'the disk is empty after the restart');
  const all = await Promise.all([get(id), get(id), get(id, { range: 'bytes=600000-600099' })]);
  assert.ok(all[0][1].equals(png) && all[1][1].equals(png)); assert.equal(all[2][0], 206); assert.ok(all[2][1].equals(png.subarray(600000, 600100)));
  assert.equal((await rpc('adminHealth')).address, 'https://x.onrender.com');
  await up(PG, 'MEDIA_DB_MB=2'); const full = await put(png); assert.equal(full.status, 409); assert.match(await full.text(), /storage of this server is full/);
  const { ticket } = await rpc('backupTicket', { password: 'my-password-1' }), r = await fetch(B + '/backup?ticket=' + ticket, { headers: { cookie: c } }); fs.writeFileSync(F, Buffer.from(await r.arrayBuffer()));
  const x = spawnSync('node', ['server/restore.js', F], { env: { ...process.env, DATABASE_URL: PG2, MEDIA_STORE: 'db', DATA_DIR: fs.mkdtempSync('/tmp/bc-free-'), SCRYPT_N: '1024', BACKUP_PASSWORD: 'my-password-1' }, encoding: 'utf8' }); assert.equal(x.status, 0, x.stderr); console.log(x.stdout.trim());
  await up(PG2); await rpc('login', { username: 'cench', password: 'my-password-1' }); assert.ok((await get(id))[1].equals(png), 'the photo moved too');
});
