// One locked file with everything: accounts, chats, posts and media. Used to move a Blue Cench to another server and to keep safe copies.
// Format: "BCBK1", 16 bytes salt, 12 bytes nonce, then gzip lines locked with AES-256-GCM, then a 16 byte seal.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import { q, one, tx } from './db.js';
import { inDb, parts, saveParts } from './media.js';
const MAGIC = Buffer.from('BCBK1'), HEAD = 33, SKIP = ['migrations', 'sessions', 'tokens', 'problems', 'push_subs', 'media_data'];
const key = (pw, salt) => promisify(crypto.scrypt)(String(pw), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
async function tables() { // a table comes after every table it points to
  const all = (await q(`select table_name t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`)).map((r) => r.t).filter((t) => !SKIP.includes(t));
  const need = await q(`select c.conrelid::regclass::text a, c.confrelid::regclass::text b from pg_constraint c where c.contype = 'f' and c.conrelid <> c.confrelid`), out = [];
  while (out.length < all.length) { const next = all.filter((t) => !out.includes(t) && need.every((n) => n.a !== t || out.includes(n.b) || !all.includes(n.b))); if (!next.length) throw new Error('The tables point at each other in a circle.'); out.push(...next); }
  return out;
}
// All records are read in one moment, into a private work file, so a busy chat cannot leave half a story in the backup.
async function records(d, fd, order) {
  await d.q('set transaction isolation level repeatable read'); fs.writeSync(fd, JSON.stringify({ blueCench: 1, made: Date.now() }) + '\n'); let n = 0;
  for (const t of order) {
    const pk = (await d.q(`select a.attname c from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary order by array_position(i.indkey::int2[], a.attnum)`, [t])).map((r) => `"${r.c}"`);
    const at = (await d.q(`select 1 from information_schema.columns where table_name = $1 and column_name = 'at'`, [t])).length, by = [...(at ? ['"at"'] : []), ...pk].join(',') || '1';
    await d.q(`declare bk no scroll cursor for select to_jsonb(x) r from (select * from "${t}" order by ${by}) x`);
    for (;;) { const r = await d.q('fetch 500 from bk'); if (!r.length) break; n += r.length; fs.writeSync(fd, r.map((x) => JSON.stringify({ t, r: x.r }) + '\n').join('')); }
    await d.q('close bk');
  }
  return [n, (await d.q('select distinct key from media order by key')).map((r) => r.key)];
}
async function* lines(work, [n, keys], mediaDir) {
  for await (const c of fs.createReadStream(work)) yield c;
  for (const k of keys) {
    const f = path.join(mediaDir, k.slice(0, 2), k); if (!fs.existsSync(f)) { if (inDb()) for await (const c of parts(k)) yield JSON.stringify({ m: k, d: c.toString('base64') }) + '\n'; continue; }
    for await (const c of fs.createReadStream(f, { highWaterMark: 768 * 1024 })) yield JSON.stringify({ m: k, d: c.toString('base64') }) + '\n';
  }
  yield JSON.stringify({ end: n }) + '\n';
}
export async function writeBackup(out, secret, dataDir) {
  const work = path.join(dataDir, 'backup-' + crypto.randomBytes(8).toString('hex') + '.tmp'), order = await tables();
  try {
  const fd = fs.openSync(work, 'wx', 0o600); let got; try { got = await tx((d) => records(d, fd, order)); } finally { fs.closeSync(fd); }
  const c = crypto.createCipheriv('aes-256-gcm', secret.key, secret.iv); out.write(Buffer.concat([MAGIC, secret.salt, secret.iv]));
  await pipeline(Readable.from(lines(work, got, path.join(dataDir, 'media'))), zlib.createGzip({ level: 6 }), c, new Transform({ transform: (x, _e, cb) => cb(null, x), flush(cb) { this.push(c.getAuthTag()); cb(); } }), out);
  } finally { fs.rmSync(work, { force: true }); }
}
export async function lockWith(pw) { const salt = crypto.randomBytes(16); return { salt, iv: crypto.randomBytes(12), key: await key(pw, salt) }; }

function open(file, k, iv, size) { const d = crypto.createDecipheriv('aes-256-gcm', k, iv), fd = fs.openSync(file, 'r'), tag = Buffer.alloc(16); fs.readSync(fd, tag, 0, 16, size - 16); fs.closeSync(fd); d.setAuthTag(tag); return [fs.createReadStream(file, { start: HEAD, end: size - 17 }), d]; }
export async function restore(file, pw, dataDir, say = () => {}) {
  if (await one('select 1 from users limit 1')) throw new Error('This server already has accounts. A backup can only be put on an empty one.');
  const size = fs.statSync(file).size, h = Buffer.alloc(HEAD), fd = fs.openSync(file, 'r'); fs.readSync(fd, h, 0, HEAD, 0); fs.closeSync(fd);
  if (size < HEAD + 16 || !h.subarray(0, 5).equals(MAGIC)) throw new Error('This is not a Blue Cench backup.');
  const k = await key(pw, h.subarray(5, 21)), iv = h.subarray(21, 33);
  // Read it once completely before touching anything: a wrong password or a damaged file changes nothing.
  try { await pipeline(...open(file, k, iv, size), async function (s) { for await (const _ of s); }); } catch { throw new Error('The password is wrong, or the file is damaged.'); }
  const media = path.join(dataDir, 'media'), order = await tables(); let n = 0, files = 0, end = null;
  await tx(async (d) => {
    const cols = new Map(), src = open(file, k, iv, size), rl = readline.createInterface({ input: src[0].pipe(src[1]).pipe(zlib.createGunzip()), crlfDelay: Infinity }); let last = null; const got = [];
    for await (const line of rl) {
      const x = JSON.parse(line);
      if (x.t) {
        if (!order.includes(x.t)) throw new Error('This backup is from a newer Blue Cench. Update this server first.');
        if (!cols.has(x.t)) cols.set(x.t, new Set((await d.q(`select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER'`, [x.t])).map((r) => r.c)));
        const c = Object.keys(x.r).filter((y) => cols.get(x.t).has(y)).map((y) => `"${y}"`).join(',');
        await d.q(`insert into "${x.t}" (${c}) overriding system value select ${c} from jsonb_populate_record(null::"${x.t}", $1::jsonb)${x.t === 'settings' ? ' on conflict (k) do update set v = excluded.v' : ''}`, [JSON.stringify(x.r)]);
        if (++n % 5000 === 0) say(n + ' records');
      } else if (x.m) { if (!/^[a-z0-9]{20,40}$/.test(x.m)) throw new Error('Bad file name in the backup.'); const f = path.join(media, x.m.slice(0, 2), x.m); fs.mkdirSync(path.dirname(f), { recursive: true }); if (last !== x.m) { fs.rmSync(f, { force: true }); files++; last = x.m; got.push([f, x.m]); } fs.appendFileSync(f, Buffer.from(x.d, 'base64')); }
      else if ('end' in x) end = x.end;
    }
    if (end !== n) throw new Error('The backup is not complete.');
    if (inDb()) for (const [f, k] of got) await saveParts(f, k, d);
    for (const r of await d.q(`select table_name t, column_name c from information_schema.columns where table_schema = 'public' and is_identity = 'YES'`)) await d.q(`select setval(pg_get_serial_sequence($1, $2), greatest(1, (select coalesce(max("${r.c}"), 0) from "${r.t}")))`, [`"${r.t}"`, r.c]);
    await d.q('update users set online_until = 0');
  });
  return { records: n, files };
}
