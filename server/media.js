// Uploaded files: checks the real type from the first bytes, stores on disk, serves with permissions and ranges.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { one, q, tx } from './db.js';
import { AppError, bad, rid, clean } from './util.js';
import { VIS } from './rpc/shared.js';

let DIR;
export function openMedia(dataDir) { DIR = path.join(dataDir, 'media'); fs.mkdirSync(DIR, { recursive: true }); }
const file = (key) => path.join(DIR, key.slice(0, 2), key);
const MB = 1024 * 1024, PART = 512 * 1024;
// MEDIA_STORE=db keeps every file in the database too. The disk is then only a fast copy that may disappear.
export const inDb = () => process.env.MEDIA_STORE === 'db';
const ROOM = Number(process.env.MEDIA_DB_MB || 600) * MB, coming = new Map();
export async function saveParts(f, key, on) {
  await (on ? (fn) => fn(on) : tx)(async (d) => { let n = 0; for await (const c of fs.createReadStream(f, { highWaterMark: PART })) await d.q('insert into media_data (key, n, at, data) values ($1,$2,$3,$4)', [key, n++, Date.now(), c]); });
}
export async function* parts(key) { for (let n = 0; ; n++) { const r = await one('select data from media_data where key = $1 and n = $2', [key, n]); if (!r) return; yield Buffer.from(r.data); } }
// Brings a file back from the database when the disk was wiped. Two people asking at once cause one read.
function fetchBack(key) {
  if (!coming.has(key)) coming.set(key, (async () => {
    const f = file(key), tmp = f + '.' + rid(6) + '.part'; fs.mkdirSync(path.dirname(f), { recursive: true });
    try { await pipeline(parts(key), fs.createWriteStream(tmp)); if (!fs.statSync(tmp).size) throw new Error('gone'); fs.renameSync(tmp, f); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  })().finally(() => coming.delete(key)));
  return coming.get(key);
}
export const LIMITS = { image: 15 * MB, video: Number(process.env.MAX_VIDEO_MB || 80) * MB, audio: 25 * MB, file: Number(process.env.MAX_FILE_MB || 50) * MB };

export function sniff(b, hint = '') {
  const s = b.toString('latin1', 0, 16);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (/^GIF8[79]a/.test(s)) return 'image/gif';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WAVE') return 'audio/wav';
  if (s.slice(4, 8) === 'ftyp') return /^audio\//.test(hint) || /^M4A/.test(s.slice(8)) ? 'audio/mp4' : 'video/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return /^audio\//.test(hint) ? 'audio/webm' : 'video/webm';
  if (s.startsWith('OggS')) return 'audio/ogg';
  if (s.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  return 'application/octet-stream';
}
export const capsOf = (pro) => ({ image: LIMITS.image, video: LIMITS.video * (pro ? 4 : 1), audio: LIMITS.audio * (pro ? 4 : 1), file: LIMITS.file * (pro ? 4 : 1) });
export async function upload(req, uid, qs, pro) { // Pro accounts may store files four times as big
  const want = ['image', 'video', 'audio', 'file'].includes(qs.get('kind')) ? qs.get('kind') : 'image';
  const max = capsOf(pro)[want];
  const tooBig = () => new AppError('too_large', `That file is too big. The limit is ${Math.round(max / MB)} MB.`);
  if (Number(req.headers['content-length'] || 0) > max) throw tooBig();
  if (inDb() && (await one('select coalesce(sum(length(data)), 0)::bigint n from media_data')).n + Number(req.headers['content-length'] || 0) > ROOM) throw new AppError('full', 'The free storage of this server is full. Delete old photos or files first.');
  const key = rid(28), dest = file(key), tmp = dest + '.part';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let size = 0, head = Buffer.alloc(0);
  const guard = new Transform({ transform(c, _e, cb) {
    size += c.length;
    if (head.length < 16) head = Buffer.concat([head, c.subarray(0, 16)]);
    cb(size > max ? tooBig() : null, c);
  } });
  try {
    await pipeline(req, guard, fs.createWriteStream(tmp));
    if (!size) throw bad('That file is empty.');
    const mime = sniff(head, String(req.headers['content-type'] || ''));
    if (want !== 'file' && !mime.startsWith(want + '/')) throw bad(`That is not ${want === 'video' ? 'a video' : want === 'audio' ? 'an audio file' : 'a picture'} this app can open.`);
    fs.renameSync(tmp, dest);
    if (inDb()) await saveParts(dest, key);
    const n = (k, hi) => Math.min(hi, Math.max(0, Number(qs.get(k)) || 0));
    const m = { id: rid(20), w: Math.round(n('w', 20000)), h: Math.round(n('h', 20000)), dur: n('dur', 36000) };
    await q('insert into media (id, owner, key, mime, name, size, w, h, dur, at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [m.id, uid, key, mime, clean(qs.get('name') || '', 120, true).replace(/[\\/:*?"<>|]/g, '_'), size, m.w, m.h, m.dur, Date.now()]);
    return { ...m, mime, size };
  } catch (e) { fs.rm(tmp, { force: true }, () => {}); throw e; }
}
async function allowed(m, uid) {
  if (m.scope === 'public' || m.owner === uid) return true;
  if (m.scope.startsWith('c:')) return !!(await one('select 1 from members where conv_id = $1 and user_id = $2', [m.scope.slice(2), uid]));
  if (m.scope === 'acct') return !!(await one(`select 1 from users u where u.id = $2 and ${VIS('u', '$1')}`, [uid, m.owner]));
  return !!(await one(`select 1 from users where id = $1 and role <> 'user' and exists (select 1 from reports where open and target = $2)`, [uid, m.id]));
}
export async function serve(req, res, uid, id, download) {
  const m = /^[a-z0-9]{8,40}$/.test(id) && (await one('select * from media where id = $1', [id]));
  if (!m || !(await allowed(m, uid))) { res.writeHead(404); return res.end(); }
  const f = file(m.key);
  let st;
  if (inDb() && !fs.existsSync(f)) await fetchBack(m.key).catch(() => {});
  try { st = fs.statSync(f); } catch { res.writeHead(404); return res.end(); }
  const inline = !download && /^(image|video|audio)\//.test(m.mime);
  const h = {
    'content-type': inline ? m.mime : 'application/octet-stream',
    'content-disposition': (inline ? 'inline' : 'attachment') + `; filename*=UTF-8''${encodeURIComponent(m.name || 'blue-cench-' + m.id.slice(0, 6) + '.' + (m.mime.split('/')[1] || 'bin'))}`,
    'cache-control': 'private, max-age=31536000, immutable', 'accept-ranges': 'bytes', 'content-security-policy': "default-src 'none'; sandbox",
  };
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let a = 0, b = st.size - 1, code = 200;
  if (r && (r[1] || r[2])) {
    if (r[1]) { a = Number(r[1]); if (r[2]) b = Math.min(b, Number(r[2])); } else a = Math.max(0, st.size - Number(r[2]));
    if (a > b) { res.writeHead(416, { 'content-range': 'bytes */' + st.size }); return res.end(); }
    code = 206; h['content-range'] = `bytes ${a}-${b}/${st.size}`;
  }
  h['content-length'] = b - a + 1;
  res.writeHead(code, h);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
}
// Deletes files whose record is gone, or that were uploaded and never used for a day.
export async function sweepMedia() {
  await q(`delete from media where scope = 'me' and at < $1`, [Date.now() - 86400000]);
  if (inDb()) await q('delete from media_data d where at < $1 and not exists (select 1 from media m where m.key = d.key)', [Date.now() - 3600000]);
  if (!fs.existsSync(DIR)) return;
  for (const d of fs.readdirSync(DIR)) {
    const names = fs.readdirSync(path.join(DIR, d));
    if (!names.length) continue;
    const keep = new Set((await q('select distinct key from media where key = any($1::text[])', [names])).map((r) => r.key));
    for (const n of names) {
      const p = path.join(DIR, d, n);
      if (!keep.has(n) && Date.now() - fs.statSync(p).mtimeMs > 3600000) fs.rmSync(p, { force: true });
    }
  }
}
