import { q, one, setting } from '../db.js';
import { emit, hasSocket } from '../hub.js';
import { rid, bad, sha, forbidden } from '../util.js';

// SQL pieces used in many queries. `me` is the placeholder that holds the viewer's id.
export const NOBLOCK = (u, me) => `not exists (select 1 from blocks bl where (bl.a = ${me} and bl.b = ${u}.id) or (bl.a = ${u}.id and bl.b = ${me}))`;
export const VIS = (u, me) => `(${u}.id = ${me} or (not ${u}.banned and ${NOBLOCK(u, me)} and (not ${u}.private or exists (select 1 from follows fo where fo.a = ${me} and fo.b = ${u}.id and fo.status = 'ok'))))`;
// verified is false, true (blue tick) or 'gold' (the owner and accounts the owner chose).
export const CARD = (u) => `jsonb_build_object('id', ${u}.id, 'username', ${u}.username, 'name', ${u}.name, 'avatar', ${u}.avatar, 'verified', case when ${u}.gold then to_jsonb('gold'::text) else to_jsonb(${u}.verified) end, 'pro', (${u}.role = 'founder' or ${u}.pro_until > (extract(epoch from now()) * 1000)::bigint), 'private', ${u}.private, 'deco', ${u}.deco)`;
export const tick = (u) => (u.gold ? 'gold' : !!u.verified);
export const isPro = (u) => u.role === 'founder' || Number(u.pro_until) > Date.now(); // the owner always has Pro
export const REL = (u, me) => `(case when ${u}.id = ${me} then 'self' else coalesce((select case when status = 'ok' then 'following' else 'requested' end from follows where a = ${me} and b = ${u}.id), 'none') end)`;
export const RING = (u, me) => `(select case when count(*) = 0 then 0 when ${u}.id <> ${me} and count(*) filter (where not exists (select 1 from story_views sv where sv.story_id = s.id and sv.user_id = ${me})) > 0 then 1 else 2 end from stories s where s.user_id = ${u}.id and s.expires > (extract(epoch from now()) * 1000)::bigint)`;

export const card = (u) => u ? { id: u.id, username: u.username, name: u.name, avatar: u.avatar || null, verified: tick(u), pro: isPro(u), private: !!u.private, deco: u.deco || {} } : { id: '', username: 'deleted', name: 'Deleted account', avatar: null, verified: false, private: false };
export const isBlocked = async (a, b) => !!(await one('select 1 from blocks where (a=$1 and b=$2) or (a=$2 and b=$1)', [a, b]));
export const canSee = async (me, uid) => !!(await one(`select 1 from users u where u.id = $2 and ${VIS('u', '$1')}`, [me, uid]));

export async function audit(ctx, action, target = '', detail = '') {
  await q('insert into audit (by_id, by_name, action, target, detail, at) values ($1,$2,$3,$4,$5,$6)', [ctx.uid, ctx.user?.username || '', action, target, detail, Date.now()]);
}

// Takes ids the client uploaded, checks they are its own, gives them a scope and returns what is stored with a post or message.
export async function claimMedia(uid, arr, max, scope, kinds) {
  if (!Array.isArray(arr) || !arr.length || arr.length > max) throw bad(`Add between 1 and ${max} files.`);
  const rows = await q('select * from media where owner = $1 and id = any($2::text[])', [uid, arr.flatMap((m) => [m?.id, m?.poster]).filter((x) => typeof x === 'string')]);
  const by = new Map(rows.map((r) => [r.id, r]));
  const out = arr.map((m) => {
    const r = by.get(m?.id);
    if (!r || (r.scope !== 'me' && r.scope !== scope)) throw bad('That file was not found. Please upload it again.');
    const type = r.mime.split('/')[0];
    if (!kinds.includes(type) && !kinds.includes('file')) throw bad('That kind of file cannot be used here.');
    const o = { id: r.id, type: type === 'application' ? 'file' : type, w: r.w, h: r.h };
    if (r.dur) o.dur = r.dur;
    if (r.mime === 'image/gif') o.gif = true;
    if (by.get(m.poster)?.mime.startsWith('image/')) o.poster = m.poster;
    return { ...o, row: r, src: m };
  });
  await q(`update media set scope = $2 where scope = 'me' and id = any($1::text[])`, [rows.map((r) => r.id), scope]);
  return out;
}

let vapid = null, webpush = null;
export async function openPush() {
  const wp = await import('web-push'); webpush = wp.default || wp;
  vapid = await setting('vapid', () => webpush.generateVAPIDKeys());
  webpush.setVapidDetails(process.env.PUSH_CONTACT || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey);
}
export const pushKey = () => vapid?.publicKey || '';
// Only real browser push services, so an address sent by a client cannot make this server call private machines.
export const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
export async function push(uids, payload, { ttl = 86400, urgent = false } = {}) {
  if (!webpush || !uids.length) return;
  const subs = await q('select endpoint, sub from push_subs where user_id = any($1::text[])', [uids]);
  await Promise.allSettled(subs.map((s) => webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: ttl, urgency: urgent ? 'high' : 'normal', topic: payload.tag ? sha(payload.tag).slice(0, 32) : undefined })
    .catch((e) => { if (e.statusCode === 404 || e.statusCode === 410) return q('delete from push_subs where endpoint = $1', [s.endpoint]); })));
}
export const away = (uids) => uids.filter((u) => !hasSocket(u));

export async function notify(to, from, type, { postId = null, commentId = null, text = '', link = '', key = null } = {}) {
  if (!to || to === from) return;
  const group = { like: 'likes', comment: 'comments', reply: 'comments', mention: 'comments', follow: 'follows', accept: 'follows', sreact: 'stories', gadd: 'groups' }[type];
  if (group && (await one('select prefs from users where id = $1', [to]))?.prefs?.alerts?.[group] === false) return;
  await q(`insert into notifs (id, user_id, from_id, type, post_id, comment_id, text, link, at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    on conflict (id) do update set at = excluded.at, read = false`, [key || rid(), to, from, type, postId, commentId, text, link, Date.now()]);
  emit(to, { t: 'notif' });
}
export const unnotify = (key) => q('delete from notifs where id = $1', [key]);

// ---------- small styled things: stories, notes, posts ----------
export const FONTS = ['figtree', 'algerian', 'poppins', 'nunito', 'playfair', 'orbitron', 'pacifico', 'dancing', 'caveat', 'lobster', 'bebas', 'righteous', 'comic', 'pixel', 'mono'];
const FX = ['', 'snow', 'hearts', 'confetti', 'stars', 'fire', 'bubbles', 'lights'], MOVE = ['', 'pop', 'wave', 'glow', 'slide', 'type'];
const n01 = (v) => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 1000) / 1000;
export function style(s) {
  s = s && typeof s === 'object' ? s : {}; const o = {};
  if (FONTS.includes(s.font)) o.font = s.font; if (s.fx && FX.includes(s.fx)) o.fx = s.fx; if (s.move && MOVE.includes(s.move)) o.move = s.move;
  if (/^#[0-9a-f]{6}$/i.test(s.color)) o.color = s.color; if (['left', 'right'].includes(s.align)) o.align = s.align; if (/^g([1-9]|1[0-6])$/.test(s.bg)) o.bg = s.bg;
  if (Array.isArray(s.stickers)) { const l = s.stickers.slice(0, 12).filter((x) => typeof x?.e === 'string' && [...x.e].length <= 8 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(x.e)).map((x) => ({ e: x.e, x: n01(x.x), y: n01(x.y), s: Math.min(4, Math.max(0.5, Number(x.s) || 1)) })); if (l.length) o.stickers = l; }
  return o;
}
// What people show others: a frame around the picture, a style for the name, a colour for the profile, and a mood.
export const FRAMES = ['gold', 'neon', 'fire', 'ice', 'rainbow', 'rose', 'forest', 'crown', 'pulse', 'dots', 'imigongo', 'galaxy', 'silver', 'snow'], NAMES = ['gold', 'neon', 'fire', 'ice', 'rainbow', 'glow', 'royal', 'mint', 'sunset', 'shine'], PAGES = ['ocean', 'violet', 'ember', 'forest', 'gold', 'rose', 'night', 'aurora'];
// These need Pro. When Pro ends they stay saved, but nobody sees them until it is on again.
export const PRO_DECO = { frame: ['aurora', 'bolt', 'holo', 'orbit', 'lava', 'petal', 'tide', 'royalty'], name: ['holo', 'lava', 'aurora', 'electric', 'liquid', 'starlight'], page: ['nebula', 'holo', 'magma', 'tide', 'emerald', 'royal'], badge: ['crown', 'star', 'bolt', 'heart', 'spark', 'moon', 'sun', 'shield'], bub: ['gold', 'plasma', 'emerald', 'sunset', 'ice', 'ember', 'galaxy', 'rose'] };
export function deco(old, a, pro) {
  const o = { ...old }; for (const [k, l] of [['frame', FRAMES], ['name', NAMES], ['page', PAGES], ['badge', []], ['bub', []]]) if (k in a) { if (l.includes(a[k])) o[k] = a[k]; else if (PRO_DECO[k].includes(a[k])) { if (!pro) throw forbidden('This style comes with Cench Pro.'); o[k] = a[k]; } else delete o[k]; }
  if ('mood' in a) { const e = String(a.mood?.e || ''), t = String(a.mood?.t || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (e && [...e].length <= 8 && /\p{Extended_Pictographic}/u.test(e)) o.mood = { e, t }; else delete o.mood; }
  return o;
}
export const MUSIC = process.env.MUSIC_API || 'https://itunes.apple.com';
const SONG_HOST = process.env.MUSIC_API ? /./ : /(^|\.)(apple\.com|mzstatic\.com)$/;
const link = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' || process.env.MUSIC_API) && SONG_HOST.test(x.hostname) ? x.href.slice(0, 500) : ''; } catch { return ''; } };
export async function song(uid, s) {
  if (!s || typeof s !== 'object') return null;
  const t = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n), o = { title: t(s.title, 100) || 'Song', artist: t(s.artist, 100), start: Math.min(1200, Math.max(0, Math.round((Number(s.start) || 0) * 10) / 10)), len: Math.min(60, Math.max(5, Math.round(Number(s.len) || 15))) };
  if (s.media) { const [m] = await claimMedia(uid, [{ id: s.media }], 1, 'acct', ['audio']); return { ...o, src: 'own', media: m.id }; }
  const url = link(s.url); if (!url) throw bad('That song cannot be used.');
  return { ...o, src: 'web', url, art: link(s.art), link: link(s.link) };
}
