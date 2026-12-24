// Calls. The sound and picture go straight between the devices with WebRTC; this file only introduces them
// to each other, rings, keeps the state and writes the call history.
import { problem } from '../problems.js';
import crypto from 'node:crypto';
import { q, one, tx } from '../db.js';
import { emit } from '../hub.js';
import { bad, notFound, forbidden, AppError, rid, clean, limit } from '../util.js';
import { CARD, isBlocked, push } from './shared.js';
import { member, post, memberIds, canReach, dmWith } from './chat.js';

export const MAX_IN_CALL = 6;        // each device sends to every other device; more people need a media server
const RING_MS = Number(process.env.RING_MS || 45000), LOST_MS = Number(process.env.LOST_MS || 40000);

export function iceServers(uid) {
  const list = [], split = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
  const stun = split(process.env.STUN_URLS ?? 'stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478');
  if (stun.length) list.push({ urls: stun });
  const turn = split(process.env.TURN_URLS);
  if (turn.length) {
    if (process.env.TURN_SECRET) { // coturn "use-auth-secret": a password that stops working after 6 hours
      const username = Math.floor(Date.now() / 1000) + 21600 + ':' + uid;
      list.push({ urls: turn, username, credential: crypto.createHmac('sha1', process.env.TURN_SECRET).update(username).digest('base64') });
    } else list.push({ urls: turn, username: process.env.TURN_USER || '', credential: process.env.TURN_PASS || '' });
  }
  if (cf.list) list.push(...cf.list);
  if (om.list) list.push(...om.list.filter((x) => /^turns?:/.test([x.urls].flat()[0])));
  return { iceServers: list, relay: turn.length > 0 || !!process.env.CF_TURN_KEY_ID || !!(process.env.METERED_APP && process.env.METERED_KEY), ...(process.env.ICE_RELAY_ONLY ? { iceTransportPolicy: 'relay' } : {}) };
}
// Cloudflare Realtime TURN hands out short-lived passwords through its API. They are renewed every hour and last 8 hours.
const cf = { list: null, at: 0 };
// Open Relay (metered.ca), 20 GB a month for free. The key stays on the server; people only get the relay passwords.
const om = { list: null, at: 0 };
async function openRelay() {
  const app = String(process.env.METERED_APP || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.metered\.live$/, ''), key = String(process.env.METERED_KEY || '').trim(); if (!app || !key || Date.now() - om.at < 3600000) return;
  try {
    const r = await fetch(`${process.env.METERED_API || `https://${encodeURIComponent(app)}.metered.live`}/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(6000) }), j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j) || !j.length) throw new Error('answer ' + r.status); om.list = j; om.at = Date.now();
  } catch (e) { await problem('server', 'The call relay did not answer: ' + e.message, 'open relay').catch(() => {}); }
}
async function cloudflareTurn() {
  if (!process.env.CF_TURN_KEY_ID || Date.now() - cf.at < 3600000) return;
  try {
    const r = await fetch(`${process.env.CF_TURN_API || 'https://rtc.live.cloudflare.com'}/v1/turn/keys/${process.env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`, { method: 'POST', headers: { authorization: 'Bearer ' + process.env.CF_TURN_API_TOKEN, 'content-type': 'application/json' }, body: '{"ttl":28800}', signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    if (!r.ok || !j.iceServers) throw new Error('answer ' + r.status);
    cf.list = [j.iceServers].flat(); cf.at = Date.now();
  } catch (e) { console.error('Cloudflare TURN:', e.message); }
}
async function view(id) {
  const c = await one(`select k.id, k.conv_id "convId", k.kind, k.at, k.answered_at "answeredAt", k.ended_at "endedAt", k.status, c.kind "convKind", c.title, c.photo, ${CARD('u')} "by" from calls k join convs c on c.id = k.conv_id left join users u on u.id = k.by_id where k.id = $1`, [String(id)]);
  if (!c) return null;
  c.parties = await q(`select ${CARD('u')} "user", p.state, p.peer, p.mic, p.cam from call_parties p join users u on u.id = p.user_id where p.call_id = $1 order by p.at`, [c.id]);
  return c;
}
const live = async (id) => { const c = await one('select * from calls where id = $1 and ended_at = 0', [String(id)]); if (!c) throw notFound('This call has ended.'); return c; };
async function tell(id) { const c = await view(id); if (c) emit(c.parties.map((p) => p.user.id), { t: 'call', call: c }); return c; }

async function finish(id, status) {
  const t = Date.now();
  const c = await one('update calls set ended_at = $2, status = $3 where id = $1 and ended_at = 0 returning *', [id, t, status]);
  if (!c) return; // someone else ended it first
  await q(`update call_parties set state = case state when 'ringing' then 'missed' when 'joined' then 'left' else state end where call_id = $1`, [id]);
  await tell(id);
  await post(c.conv_id, c.by_id, 'call', '', { call: id, kind: c.kind, status, dur: c.answered_at ? Math.round((t - c.answered_at) / 1000) : 0 }, { silent: true }).catch(() => {});
  if (!c.answered_at) {
    const miss = await q(`select p.user_id from call_parties p where call_id = $1 and state in ('missed','busy')`, [id]);
    const by = await one('select name from users where id = $1', [c.by_id || '']);
    push(miss.map((m) => m.user_id), { title: c.kind === 'video' ? 'Missed video call' : 'Missed call', body: by?.name || '', url: '/#/messages/' + c.conv_id, tag: 'call:' + id }).catch(() => {});
  }
}
async function check(id) { // ends the call when nobody is left to talk to
  const c = await one(`select k.*, c.kind ck, (select count(*)::int from call_parties where call_id = k.id and state = 'joined') joined, (select count(*)::int from call_parties where call_id = k.id and state = 'ringing') ringing,
    (select state from call_parties where call_id = k.id and user_id <> k.by_id limit 1) other, exists (select 1 from call_parties where call_id = k.id and user_id = k.by_id and state = 'joined') caller from calls k join convs c on c.id = k.conv_id where k.id = $1 and ended_at = 0`, [id]);
  if (!c) return;
  if (c.answered_at) { if (c.joined < (c.ck === 'dm' ? 2 : 1) || (c.joined < 2 && !c.ringing && c.ck === 'group')) await finish(id, 'ended'); return; }
  if (!c.caller) return finish(id, 'cancelled');
  if (!c.ringing) return finish(id, c.ck === 'dm' && ['declined', 'busy'].includes(c.other) ? c.other : 'missed');
}
export const methods = {
  async ice(ctx) { await Promise.all([cloudflareTurn(), openRelay()]); return iceServers(ctx.uid); },
  async startCall(ctx, a) {
    await limit('call:' + ctx.uid, 30, 600000, 'Too many calls. Please wait a few minutes.');
    const c = await member(ctx, a.convId || (await dmWith(ctx, a.userId))), kind = a.kind === 'video' ? 'video' : 'audio';
    const ex = await one('select id from calls where conv_id = $1 and ended_at = 0', [c.id]);
    if (ex) return methods.joinCall(ctx, { ...a, id: ex.id });
    if (c.kind === 'dm') {
      if (!c.other || (await isBlocked(ctx.uid, c.other))) throw forbidden('You cannot call this account.');
      if (!(await canReach(ctx.uid, c.other, 'whoCall'))) throw forbidden('This person only accepts calls from people they follow.');
    } else if (c.perms.call !== 'all' && c.role === 'member') throw forbidden('Only admins can start calls in this group.');
    await leaveOthers(ctx.uid);
    const id = rid(), t = Date.now(), others = (await memberIds(c.id)).filter((x) => x !== ctx.uid);
    const busy = new Set((await q(`select p.user_id from call_parties p join calls k on k.id = p.call_id and k.ended_at = 0 where p.state = 'joined' and p.user_id = any($1::text[])`, [others])).map((x) => x.user_id));
    await tx(async (d) => {
      await d.q('insert into calls (id, conv_id, kind, by_id, at) values ($1,$2,$3,$4,$5)', [id, c.id, kind, ctx.uid, t]);
      await d.q(`insert into call_parties values ($1,$2,'joined',$3,true,$4,$5,$5)`, [id, ctx.uid, peer(a.peer), !!a.cam, t]);
      for (const o of others) await d.q('insert into call_parties (call_id, user_id, state, at) values ($1,$2,$3,$4)', [id, o, busy.has(o) ? 'busy' : 'ringing', t]);
    });
    const v = await tell(id);
    push(others.filter((o) => !busy.has(o)), { title: ctx.user.name, body: (kind === 'video' ? 'Video call' : 'Voice call') + (c.kind === 'group' ? ' in ' + c.title : ''), url: '/#/messages/' + c.id, tag: 'call:' + id, call: id }, { ttl: 40, urgent: true }).catch(() => {});
    if (busy.size === others.length) await finish(id, 'busy');
    return v;
  },
  async joinCall(ctx, a) {
    const c = await live(a.id);
    await member(ctx, c.conv_id);
    const n = (await one(`select count(*)::int n from call_parties where call_id = $1 and state = 'joined' and user_id <> $2`, [c.id, ctx.uid])).n;
    if (n >= MAX_IN_CALL) throw new AppError('full', `This call is full. Up to ${MAX_IN_CALL} people can join.`);
    await leaveOthers(ctx.uid, c.id);
    const t = Date.now();
    await q(`insert into call_parties values ($1,$2,'joined',$3,$4,$5,$6,$6) on conflict (call_id, user_id) do update set state = 'joined', peer = excluded.peer, mic = excluded.mic, cam = excluded.cam, ping = excluded.ping`, [c.id, ctx.uid, peer(a.peer), a.mic !== false, !!a.cam, t]);
    if (ctx.uid !== c.by_id && !c.answered_at) await q(`update calls set answered_at = $2, status = 'active' where id = $1 and answered_at = 0`, [c.id, t]);
    return tell(c.id);
  },
  async declineCall(ctx, { id }) {
    await q(`update call_parties set state = 'declined' where call_id = $1 and user_id = $2 and state = 'ringing'`, [String(id), ctx.uid]);
    await tell(String(id)); await check(String(id));
    return { ok: true };
  },
  async leaveCall(ctx, a) {
    // `peer` stops an old tab from hanging up a call that moved to another device
    await q(`update call_parties set state = 'left' where call_id = $1 and user_id = $2 and state = 'joined' and ($3 = '' or peer = $3)`, [String(a.id), ctx.uid, peer(a.peer)]);
    await tell(String(a.id)); await check(String(a.id));
    return { ok: true };
  },
  async callMedia(ctx, a) { await q(`update call_parties set mic = $3, cam = $4 where call_id = $1 and user_id = $2 and state = 'joined'`, [String(a.id), ctx.uid, !!a.mic, !!a.cam]); await tell(String(a.id)); return { ok: true }; },
  async callPing(ctx, a) {
    const r = await one(`update call_parties p set ping = $4 from calls k where k.id = p.call_id and k.ended_at = 0 and p.call_id = $1 and p.user_id = $2 and p.state = 'joined' and p.peer = $3 returning 1 x`, [String(a.id), ctx.uid, peer(a.peer), Date.now()]);
    return { ok: !!r, call: a.full ? await view(a.id) : undefined };
  },
  async activeCalls(ctx) { // a page that was just opened, or came back online, may have missed the ring
    const r = await q(`select k.id from calls k join call_parties p on p.call_id = k.id and p.user_id = $1 where k.ended_at = 0 and p.state in ('ringing','joined')`, [ctx.uid]);
    return { items: await Promise.all(r.map((x) => view(x.id))) };
  },
  async callHistory(ctx, { before }) {
    const r = await q(`select k.id, k.conv_id "convId", k.kind, k.status, k.at, k.answered_at "answeredAt", k.ended_at "endedAt", k.by_id = $1 mine, p.state, c.kind "convKind", c.title, c.photo,
      case when c.kind = 'dm' then (select ${CARD('u')} from members o join users u on u.id = o.user_id where o.conv_id = c.id and o.user_id <> $1) end "user"
      from call_parties p join calls k on k.id = p.call_id join convs c on c.id = k.conv_id where p.user_id = $1 and k.ended_at > 0 and k.at < $2 order by k.at desc limit 31`, [ctx.uid, before || 9e15]);
    return { items: r.slice(0, 30), next: r.length > 30 ? r[29].at : null };
  },
};
const peer = (s) => clean(s, 40, true).replace(/[^\w-]/g, '');
async function leaveOthers(uid, keep = '') {
  for (const c of await q(`update call_parties p set state = 'left' from calls k where k.id = p.call_id and k.ended_at = 0 and p.user_id = $1 and p.state = 'joined' and k.id <> $2 returning k.id`, [uid, keep])) { await tell(c.id); await check(c.id); }
}
// Passes connection details from one device to another, only between people who are both in the call.
const seats = new Map();
export async function signal(uid, m) {
  if (typeof m.call !== 'string' || typeof m.to !== 'string' || JSON.stringify(m.data ?? null).length > 64000) return;
  const k = m.call + ':' + uid + ':' + m.to, t = Date.now();
  if (!(seats.get(k) > t)) {
    const r = await one(`select count(*)::int n from call_parties p join calls c on c.id = p.call_id and c.ended_at = 0 where p.call_id = $1 and p.state = 'joined' and p.user_id = any($2::text[])`, [m.call, [uid, m.to]]);
    if (r.n !== 2) return;
    seats.set(k, t + 5000);
    if (seats.size > 5000) for (const [a, x] of seats) if (x < t) seats.delete(a);
  }
  emit(m.to, { t: 'sig', call: m.call, uid, from: String(m.from).slice(0, 40), peer: String(m.peer || '').slice(0, 40), data: m.data });
}
export async function sweepCalls() {
  const t = Date.now();
  for (const c of await q('select id, by_id from calls where ended_at = 0 and answered_at = 0 and at < $1', [t - RING_MS])) await finish(c.id, 'missed');
  for (const c of await q(`update call_parties p set state = case p.state when 'ringing' then 'missed' else 'left' end from calls k where k.id = p.call_id and k.ended_at = 0 and ((p.state = 'joined' and p.ping < $1) or (p.state = 'ringing' and k.at < $2)) returning k.id`, [t - LOST_MS, t - RING_MS])) { await tell(c.id); await check(c.id); }
}
export { bad };
