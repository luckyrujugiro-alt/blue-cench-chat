import crypto from 'node:crypto';
import { promisify } from 'node:util';

export class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export const bad = (m) => new AppError('bad_request', m);
export const notFound = (m = 'Not found') => new AppError('not_found', m);
export const forbidden = (m = 'You cannot do that.') => new AppError('forbidden', m);
export const DAY = 86400000;

export function rid(n = 14) {
  const b = crypto.randomBytes(n);
  let s = '';
  for (const x of b) s += (x % 36).toString(36);
  return s;
}
export const secret = (n = 32) => crypto.randomBytes(n).toString('base64url');
export const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const scrypt = promisify(crypto.scrypt);
const N = Number(process.env.SCRYPT_N || 32768); // the tests lower this to run fast
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 32, { N, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  return ['s1', N, salt.toString('base64url'), key.toString('base64url')].join('$');
}
export async function checkPassword(pw, stored) {
  const [v, n, salt, key] = String(stored || `s1$${N}$AAAAAAAAAAAAAAAAAAAAAA$AAAA`).split('$');
  const want = Buffer.from(key, 'base64url');
  const got = await scrypt(String(pw), Buffer.from(salt, 'base64url'), 32, { N: Number(n), r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  return v === 's1' && want.length === 32 && crypto.timingSafeEqual(want, got);
}

// Trim, strip control characters, cap the length. single folds all whitespace to one space.
export function clean(s, max, single = false) {
  s = String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n');
  s = single ? s.replace(/\s+/g, ' ') : s.replace(/\n{3,}/g, '\n\n');
  return [...s.trim()].slice(0, max).join('');
}
export const tagsOf = (t) => [...new Set([...String(t).matchAll(/#([\p{L}\p{N}_]{1,50})/gu)].map((m) => m[1].toLowerCase()))].slice(0, 30);
export const mentionsOf = (t) => [...new Set([...String(t).toLowerCase().matchAll(/(?<![\w.])@([a-z0-9][a-z0-9._]{1,28}[a-z0-9])/g)].map((m) => m[1]))].slice(0, 20);
export const likeEsc = (s) => s.replace(/[\\%_]/g, '\\$&');

// Sliding-window rate limits. With REDIS_URL they are shared by every server; otherwise they live in memory.
const hits = new Map();
let redis = null;
export const useRedisForLimits = (r) => { redis = r; };
export async function limit(key, max, ms, message = 'Too many attempts. Please wait a few minutes and try again.') {
  if (process.env.NO_LIMITS) return;
  if (redis) {
    const k = 'bc:rl:' + key + ':' + Math.floor(Date.now() / ms);
    const n = await redis.incr(k);
    if (n === 1) await redis.pexpire(k, ms);
    if (n > max) throw new AppError('rate_limited', message);
    return;
  }
  const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < ms);
  if (arr.length >= max) throw new AppError('rate_limited', message);
  arr.push(t);
  hits.set(key, arr);
  if (hits.size > 20000) for (const [k, v] of hits) if (t - v[v.length - 1] > 3600000) hits.delete(k);
}
