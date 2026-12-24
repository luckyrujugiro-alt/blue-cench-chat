import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDb, closeDb, one, q, dbKind } from './db.js';
import { openHub, attach, detach, beat, closeHub } from './hub.js';
import { openMedia, upload, serve, sweepMedia } from './media.js';
import { openPush, isPro } from './rpc/shared.js';
import { proEnding } from './rpc/more.js';
import { call } from './rpc/index.js';
import { typing, dropSignal, chatJobs } from './rpc/chat.js';
import { signal, sweepCalls, iceServers } from './rpc/calls.js';
import { SESSION_TTL } from './rpc/account.js';
import { beacon } from './beacon.js';
import { page, PAGES } from './pages.js';
import { problem } from './problems.js';
import { writeBackup } from './backup.js';
import { tickets } from './rpc/index.js';
import { AppError, sha, rid, limit } from './util.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DIST = path.join(ROOT, 'dist');
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const APPS = path.resolve(process.env.APPS_DIR || path.join(ROOT, 'apps'));
const PORT = Number(process.env.PORT || 3000), TLS_PORT = Number(process.env.HTTPS_PORT ?? 3443), HOST = process.env.HOST || '0.0.0.0';
const STATUS = { bad_request: 400, unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409, full: 409, too_large: 413, rate_limited: 429 };
process.env.SETUP_CODE_NOW = process.env.SETUP_CODE || rid(8);
if (!process.env.PUBLIC_URL && process.env.RENDER_EXTERNAL_URL) process.env.PUBLIC_URL = process.env.RENDER_EXTERNAL_URL;
fs.mkdirSync(DATA, { recursive: true });
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('The web app is not built yet. Run: npm run build'); process.exit(1); }

const loop = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
function context(req) {
  const peer = req.socket.remoteAddress || '', h = req.headers;
  const proxied = !!(h['x-forwarded-for'] || h['cf-connecting-ip']), trust = process.env.TRUST_PROXY === '1' || process.env.RENDER === 'true' || loop(peer);
  // The last address in the list is the one our own proxy added; earlier ones can be made up by the caller.
  const ip = trust && proxied ? String(h['cf-connecting-ip'] || h['x-forwarded-for'].split(',').pop()).trim().slice(0, 60) : peer;
  const secure = !!req.socket.encrypted || (trust && h['x-forwarded-proto'] === 'https');
  return { ip, secure, local: loop(peer) && !proxied, ua: h['user-agent'] || '', origin: process.env.PUBLIC_URL?.replace(/\/$/, '') || (secure ? 'https://' : 'http://') + h.host };
}
const cookie = (req) => /(?:^|;\s*)bc_sid=([\w-]{20,64})/.exec(req.headers.cookie || '')?.[1];
async function signIn(ctx, req) {
  const t = cookie(req);
  if (!t) return;
  const sid = sha(t), s = await one('select u.*, s.last_at, s.at s_at from sessions s join users u on u.id = s.user_id where s.id = $1', [sid]);
  if (!s || s.banned || Date.now() - s.last_at > SESSION_TTL) return;
  ctx.uid = s.id; ctx.user = s; ctx.sid = sid;
  if (Date.now() - s.last_at > 600000) q('update sessions set last_at = $2, ip = $3 where id = $1', [sid, Date.now(), ctx.ip]).catch(() => {});
}
// A page on another website can make a browser send our cookie, but cannot set this header or fake the origin.
const sameOrigin = (req) => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host || (process.env.PUBLIC_URL && o === new URL(process.env.PUBLIC_URL).origin); } catch { return false; } };

const SEC = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(self), display-capture=(self)',
};
const CSP = "default-src 'self'; img-src 'self' data: blob: https://*.mzstatic.com; media-src 'self' blob: https://*.itunes.apple.com https://*.mzstatic.com" + (process.env.MUSIC_API ? ' ' + new URL(process.env.MUSIC_API).origin : '') + "; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss: https://bluecench.mrshopkicks.com; font-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const files = new Map();
function asset(p) {
  if (files.has(p)) return files.get(p);
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return null;
  const body = fs.readFileSync(f), type = TYPES[path.extname(f)] || 'application/octet-stream';
  const a = { body, type, etag: '"' + sha(body.toString('latin1')).slice(0, 20) + '"', gz: /text|svg|json/.test(type) ? zlib.gzipSync(body, { level: 9 }) : null };
  files.set(p, a);
  return a;
}
function sendStatic(req, res, url) {
  let p; try { p = decodeURIComponent(url.pathname); } catch { p = '/'; }
  const a = asset(p === '/' ? 'index.html' : p.slice(1)) || (path.extname(p) ? null : asset('index.html'));
  if (!a) { res.writeHead(404); return res.end('Not found'); }
  const h = { ...SEC, 'content-type': a.type, etag: a.etag, vary: 'accept-encoding', 'cache-control': url.searchParams.has('v') || a.type === 'font/woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (a.type.startsWith('text/html')) h['content-security-policy'] = CSP;
  if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, h); return res.end(); }
  const gz = a.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gz) h['content-encoding'] = 'gzip';
  res.writeHead(200, h);
  res.end(req.method === 'HEAD' ? undefined : gz ? a.gz : a.body);
}
const readBody = (req, max) => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > max) { no(new AppError('too_large', 'That request is too big.')); req.destroy(); } else parts.push(c); });
  req.on('end', () => ok(Buffer.concat(parts).toString('utf8'))); req.on('error', no);
});
async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), ctx = context(req);
  const json = (code, o, h = {}) => { res.writeHead(code, { ...SEC, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(o)); };
  const cookies = [];
  ctx.setCookie = (v) => { cookies[0] = `bc_sid=${v}; Path=/; HttpOnly; SameSite=Lax${ctx.secure ? '; Secure' : ''}; Max-Age=${v ? Math.floor(SESSION_TTL / 1000) : 0}`; };
  try {
    if (url.pathname === '/health') return json(200, { ok: !!(await one('select 1 x')), app: 'blue-cench' }, { 'access-control-allow-origin': '*' });
    if (req.method === 'POST') {
      if (req.headers['x-blue-cench'] !== '1' || !sameOrigin(req)) throw new AppError('forbidden', 'This request did not come from the app.');
      await signIn(ctx, req);
      if (url.pathname === '/upload') {
        if (!ctx.uid) throw new AppError('unauthorized', 'Please log in again.');
        await limit('up:' + ctx.uid, 240, 3600000);
        return json(200, { ok: true, data: await upload(req, ctx.uid, url.searchParams, isPro(ctx.user)) });
      }
      if (url.pathname.startsWith('/rpc/')) {
        let args; try { args = JSON.parse((await readBody(req, 256 * 1024)) || '{}'); } catch (e) { throw e.code ? e : new AppError('bad_request', 'Bad request.'); }
        const data = await call(url.pathname.slice(5), ctx, args);
        return json(200, { ok: true, data }, cookies.length ? { 'set-cookie': cookies } : {});
      }
      throw new AppError('not_found', 'Not found');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (PAGES.includes(url.pathname.slice(1))) { const b = page(url.pathname.slice(1)); res.writeHead(200, { ...SEC, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'" }); return res.end(req.method === 'HEAD' ? undefined : b); }
    if (url.pathname === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /rpc/\nDisallow: /media/\n'); }
    if (url.pathname === '/ads.txt') { res.writeHead(process.env.ADS_TXT ? 200 : 404, { 'content-type': 'text/plain' }); return res.end((process.env.ADS_TXT || '') + '\n'); }
    if (url.pathname === '/backup') { // a ticket works once, for a minute, and only for the founder who typed the password
      await signIn(ctx, req); const k = tickets.get(url.searchParams.get('ticket')); tickets.delete(url.searchParams.get('ticket')); if (!k || k.uid !== ctx.uid || k.until < Date.now()) { res.writeHead(404); return res.end('This link was used or is too old.'); }
      res.writeHead(200, { ...SEC, 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="blue-cench-${new Date().toISOString().slice(0, 10)}.bcbackup"` });
      return await writeBackup(res, k.secret, DATA);
    }
    // The Android and desktop apps, when someone put them in the folder called apps.
    if (url.pathname === '/apps.json') { const os_ = (f) => (/\.apk$/i.test(f) ? 'android' : /mac|darwin|\.dmg$/i.test(f) ? 'mac' : /win/i.test(f) || /\.exe$/i.test(f) ? 'windows' : /linux|\.AppImage$|\.tar\.gz$/i.test(f) ? 'linux' : null); const items = (fs.existsSync(APPS) ? fs.readdirSync(APPS) : []).map((f) => ({ file: f, os: os_(f), size: fs.statSync(path.join(APPS, f)).size })).filter((x) => x.os); return json(200, { items }); }
    if (url.pathname.startsWith('/apps/')) {
      const name = decodeURIComponent(url.pathname.slice(6)), f = path.join(APPS, name);
      if (!/^[\w][\w. -]*$/.test(name) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { ...SEC, 'content-type': /\.apk$/i.test(name) ? 'application/vnd.android.package-archive' : 'application/octet-stream', 'content-length': fs.statSync(f).size, 'content-disposition': `attachment; filename="${name}"` });
      if (req.method === 'HEAD') return res.end();
      return void fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
    }
    if (url.pathname.startsWith('/media/')) {
      await signIn(ctx, req);
      if (!ctx.uid) { res.writeHead(401); return res.end(); }
      return serve(req, res, ctx.uid, url.pathname.slice(7), url.searchParams.has('download'));
    }
    sendStatic(req, res, url);
  } catch (e) {
    if (!(e instanceof AppError)) { console.error(new Date().toISOString(), url.pathname, e); problem('server', e.message, url.pathname + '\n' + (e.stack || '')); }
    if (res.headersSent) return res.destroy();
    json(STATUS[e.code] || 500, { ok: false, error: e instanceof AppError ? { code: e.code, message: e.message } : { code: 'error', message: 'Something went wrong on the server. Please try again.' } });
  }
}
const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
async function upgrade(req, sock, head) {
  sock.on('error', () => {});
  try {
    const ctx = context(req);
    if (new URL(req.url, 'http://x').pathname !== '/ws' || !sameOrigin(req)) return sock.destroy();
    await signIn(ctx, req);
    if (!ctx.uid) { sock.write('HTTP/1.1 401 Unauthorized\r\nconnection: close\r\n\r\n'); return sock.destroy(); }
    wss.handleUpgrade(req, sock, head, (ws) => {
      ws.alive = true; let budget = 300;
      const refill = setInterval(() => { budget = 300; }, 10000);
      ws.on('pong', () => { ws.alive = true; });
      ws.on('message', async (raw) => {
        if (--budget < 0) return;
        try {
          const m = JSON.parse(raw);
          if (m.t === 'typing') await typing(ctx.uid, m.conv);
          else if (m.t === 'sig') await signal(ctx.uid, m);
          else if (m.t === 'drop') await dropSignal(ctx.uid, m);
          else if (m.t === 'ping') ws.send('{"t":"pong"}');
        } catch (e) { if (!(e instanceof SyntaxError)) { console.error('ws:', e.message); problem('server', e.message, 'live\n' + (e.stack || '')); } }
      });
      ws.on('error', () => {});
      ws.on('close', () => { clearInterval(refill); detach(ws); });
      attach(ws, ctx.uid, ctx.sid).then(() => ws.send('{"t":"hello"}'));
    });
  } catch (e) { console.error('ws:', e.message); sock.destroy(); }
}

await openDb(DATA);
await openHub();
openMedia(DATA);
await openPush();
const servers = [http.createServer(handle)];
servers[0].listen(PORT, HOST);
if (TLS_PORT && process.env.HTTPS !== '0') {
  const f = path.join(DATA, 'https.json');
  let c; try { c = JSON.parse(fs.readFileSync(f)); if (c.until < Date.now()) c = null; } catch {}
  if (!c) {
    const { default: selfsigned } = await import('selfsigned');
    const ips = Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4').map((x) => ({ type: 7, ip: x.address }));
    const until = new Date(Date.now() + 365 * 86400000);
    const p = await selfsigned.generate([{ name: 'commonName', value: 'Blue Cench' }], { keySize: 2048, algorithm: 'sha256', notAfterDate: until, extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...ips] }] });
    c = { key: p.private, cert: p.cert, until: +until };
    fs.writeFileSync(f, JSON.stringify(c), { mode: 0o600 });
  }
  servers.push(https.createServer({ key: c.key, cert: c.cert }, handle));
  servers[1].on('error', (e) => console.error('https:', e.message));
  servers[1].listen(TLS_PORT, HOST);
}
for (const s of servers) s.on('upgrade', upgrade);
servers[0].on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Close the other program or set PORT to another number.` : e.message); process.exit(1); });

const quiet = beacon({ port: servers[1] ? TLS_PORT : PORT, secure: !!servers[1], name: process.env.SERVER_NAME || os.hostname() });
const every = (ms, fn) => setInterval(() => Promise.resolve().then(fn).catch((e) => { console.error('job:', e.message); problem('server', e.message, 'job\n' + (e.stack || '')); }), ms);
// SAVE_HOURS=1: with nobody connected the jobs wait, so a free database can rest and its monthly hours last.
const awake = (fn) => () => (process.env.SAVE_HOURS === '1' && !wss.clients.size ? null : fn());
every(Number(process.env.SWEEP_MS || 5000), awake(sweepCalls));
every(Number(process.env.SWEEP_MS || 5000), awake(chatJobs));
every(30000, async () => { const seen = new Set(); for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); if (ws.uid) seen.add(ws.uid); } for (const u of seen) await beat(u); });
every(3600000, awake(async () => { await sweepMedia(); await proEnding(); const t = Date.now(); await q('delete from problems where last < $1', [t - 30 * 86400000]); await q('delete from notes where expires < $1', [t]); await q('delete from tokens where expires < $1', [t]); await q('delete from sessions where last_at < $1', [t - SESSION_TTL]); await q('delete from notifs where at < $1', [t - 90 * 86400000]); }));

const lan = Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal).map((x) => x.address);
console.log(`\n  Blue Cench is running.\n\n  On this computer:   http://localhost:${PORT}`);
if (servers[1]) for (const a of lan) console.log(`  On your Wi-Fi:      https://${a}:${TLS_PORT}   (the browser warns once because the certificate is home-made)`);
console.log(`\n  Database: ${dbKind}\n  Files:    ${DATA}\n  Calls between different networks: ${iceServers('x').relay ? 'TURN relay configured' : 'no TURN relay set, some mobile networks will not connect'}`);
if (!(await one('select 1 from users limit 1'))) console.log(`\n  No accounts yet. The first account becomes the founder.\n  Setup code, if you sign up from another device: ${process.env.SETUP_CODE_NOW}`);
console.log('\n  Press Ctrl+C to stop.\n');
let stopping = false;
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => {
  if (stopping) return; stopping = true;
  for (const ws of wss.clients) ws.terminate();
  quiet(); for (const x of servers) x.close();
  await q('update users set online_until = 0 where online_until > 0').catch(() => {});
  closeHub(); await closeDb().catch(() => {}); process.exit(0);
});
