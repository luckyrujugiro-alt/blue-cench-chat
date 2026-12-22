// Live events. Each signed-in tab holds one WebSocket. emit() reaches a person on every device, and on
// every server when REDIS_URL is set.
import { q, one } from './db.js';
import { useRedisForLimits } from './util.js';

const socks = new Map(); // user id -> Set of sockets
let pub = null;
export let redisOn = false;
export async function openHub() {
  if (!process.env.REDIS_URL) return;
  const { Redis } = await import('ioredis');
  pub = new Redis(process.env.REDIS_URL);
  const sub = new Redis(process.env.REDIS_URL);
  for (const r of [pub, sub]) r.on('error', (e) => console.error('redis:', e.message));
  await sub.subscribe('bc:evt');
  sub.on('message', (_c, m) => { const { to, evt } = JSON.parse(m); deliver(to, evt); });
  useRedisForLimits(pub);
  redisOn = true;
}
function deliver(to, evt) {
  const s = JSON.stringify(evt);
  for (const id of to) for (const ws of socks.get(id) || []) {
    if (evt.t === 'logout' && evt.sid !== undefined && ws.sid !== evt.sid && evt.sid !== '*') continue;
    if (ws.readyState === 1) ws.send(s);
    if (evt.t === 'logout') setTimeout(() => ws.close(4001, 'signed out'), 50);
  }
}
export function emit(to, evt) {
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!list.length) return;
  if (pub) pub.publish('bc:evt', JSON.stringify({ to: list, evt })).catch(() => {});
  else deliver(list, evt);
}
const LIVE = 70000;
const partners = async (uid) => (await q(
  `select distinct o.user_id id from members m join convs c on c.id = m.conv_id and c.kind = 'dm' join members o on o.conv_id = c.id and o.user_id <> $1 where m.user_id = $1`, [uid])).map((r) => r.id);
export async function presence(uid) {
  const u = await one('select online_until, last_seen, prefs from users where id = $1', [uid]);
  if (!u || u.prefs.lastSeen === 'none') return;
  emit(await partners(uid), { t: 'presence', id: uid, online: u.online_until > Date.now(), seen: u.last_seen });
}
export async function attach(ws, uid, sid) {
  ws.uid = uid; ws.sid = sid;
  if (!socks.has(uid)) socks.set(uid, new Set());
  socks.get(uid).add(ws);
  await beat(uid, true);
}
export async function beat(uid, announce) {
  const t = Date.now();
  await q('update users set online_until = $2, last_seen = $3 where id = $1', [uid, t + LIVE, t]);
  if (announce) presence(uid).catch(() => {});
}
export async function detach(ws) {
  const set = socks.get(ws.uid);
  if (!set) return;
  set.delete(ws);
  if (set.size) return;
  socks.delete(ws.uid);
  await q('update users set online_until = 0, last_seen = $2 where id = $1', [ws.uid, Date.now()]).catch(() => {});
  presence(ws.uid).catch(() => {});
}
export const hasSocket = (uid) => socks.has(uid);
export const connections = () => { let n = 0; for (const s of socks.values()) n += s.size; return n; };
export const closeHub = () => { if (pub) pub.disconnect(); };
