import fs from 'node:fs';
import os from 'node:os';
import { q, one, dbKind, setting, setSetting } from '../db.js';
import { problem } from '../problems.js';
import { lockWith } from '../backup.js';
import { connections, redisOn, emit } from '../hub.js';
import { mailOn, sendMail } from '../mail.js';
import { AppError, notFound, forbidden, bad, rid, clean, limit, likeEsc, DAY, secret, checkPassword } from '../util.js';
import { CARD, REL, NOBLOCK, audit, notify } from './shared.js';
import * as account from './account.js';
import * as people from './people.js';
import * as posts from './posts.js';
import * as stories from './stories.js';
import * as chat from './chat.js';
import * as calls from './calls.js';
import * as more from './more.js';

export const tickets = new Map(); // one-time links for a backup download
const general = {
  async notifs(ctx, { before }) {
    const r = await q(`select n.id, n.type, ${CARD('u')} "user", case when p.id is not null then jsonb_build_object('id', p.id, 'media', p.media->0) end post, n.text, n.link, n.at, n.read, ${REL('u', '$1')} relation,
        exists (select 1 from follows where a = u.id and b = $1 and status = 'pending') and n.type = 'request' pending
      from notifs n left join users u on u.id = n.from_id left join posts p on p.id = n.post_id where n.user_id = $1 and n.at < $2 and (u.id is null or (not u.banned and ${NOBLOCK('u', '$1')})) order by n.at desc limit 31`, [ctx.uid, before || 9e15]);
    return { items: r.slice(0, 30), next: r.length > 30 ? r[29].at : null };
  },
  async readNotifs(ctx) { await q('update notifs set read = true where user_id = $1 and not read', [ctx.uid]); return { ok: true }; },
  async badges(ctx) {
    const r = await one(`select (select count(*)::int from notifs n left join users u on u.id = n.from_id where n.user_id = $1 and not read and type <> 'request' and (u.id is null or (not u.banned and ${NOBLOCK('u', '$1')}))) notifs,
      (select count(*)::int from follows where b = $1 and status = 'pending') requests,
      (select count(*)::int from members m where m.user_id = $1 and not m.hidden and not m.archived and m.muted_until < $2 and exists (select 1 from messages x where x.conv_id = m.conv_id and x.id > greatest(m.last_read, m.cleared) and x.from_id is distinct from $1 and x.kind <> 'system' and not x.deleted)) messages`, [ctx.uid, Date.now()]);
    return { ...r, role: ctx.user.role, admin: ctx.user.role !== 'user' };
  },
  async report(ctx, a) {
    await limit('report:' + ctx.uid, 20, 3600000);
    const id = String(a.id || ''); let preview = '';
    if (a.kind === 'post') preview = (await one('select left(caption, 140) x from posts where id = $1', [id]))?.x;
    else if (a.kind === 'comment') preview = (await one('select left(text, 140) x from comments where id = $1', [id]))?.x;
    else if (a.kind === 'user') preview = '@' + ((await one('select username x from users where id = $1', [id]))?.x || '');
    else if (a.kind === 'group') { await chat.member(ctx, id); preview = (await one('select title x from convs where id = $1', [id])).x; }
    // The reporter chooses to share this one message. Nothing else from the chat is shown to moderators.
    else if (a.kind === 'message') { const m = await chat.methods.message(ctx, { id }); preview = '@' + m.from.username + ': ' + chat.previewOf(m).slice(0, 300); }
    else if (a.kind === 'idea') { preview = clean(a.text, 600); if (preview.length < 4) throw bad('Write your idea first.'); emit((await q(`select id from users where role = 'founder'`)).map((u) => u.id), { t: 'newuser' }); }
    else throw bad('Unknown report type.');
    if (preview == null) throw notFound();
    await q('insert into reports (id, by_id, kind, target, reason, preview, at) values ($1,$2,$3,$4,$5,$6,$7)', [rid(), ctx.uid, a.kind, id, clean(a.reason, 300, true) || 'Not specified', preview, Date.now()]);
    return { ok: true };
  },
};
const staff = (ctx, founder) => { if (ctx.user.role === 'user' || (founder && ctx.user.role !== 'founder')) throw forbidden(founder ? 'Only the founder can do that.' : 'Your account does not have access to this page.'); };
const target = async (ctx, id) => { const u = await one('select * from users where id = $1', [String(id)]); if (!u) throw notFound('This account does not exist.'); if (u.id === ctx.uid || u.role === 'founder' || (u.role === 'moderator' && ctx.user.role !== 'founder')) throw forbidden('You cannot change this account.'); return u; };
const admin = {
  // The app tells the server when a page breaks. Only the message and place, never what the person wrote.
  async problem(ctx, a) { await limit('problem:' + ctx.ip, 20, 3600000); await problem('app', clean(a.message, 300, true), clean(a.detail, 1500) + '\n' + String(ctx.ua).slice(0, 160)); return { ok: true }; },
  async adminHealth(ctx) {
    staff(ctx, true); const disk = await fs.promises.statfs(process.env.DATA_DIR || '.').catch(() => null);
    return { problems: await q('select * from problems order by last desc limit 50'), disk: disk && { free: disk.bavail * disk.bsize, all: disk.blocks * disk.bsize }, load: os.loadavg()[0] / os.cpus().length, node: process.version, address: process.env.PUBLIC_URL || '', online: !!process.env.PUBLIC_URL, email: mailOn(), contact: !!process.env.CONTACT_EMAIL, relay: calls.iceServers('x').relay };
  },
  // A real email to the owner, so they can see that it arrives.
  async testMail(ctx, a) {
    staff(ctx, true); await limit('testmail:' + ctx.uid, 6, 3600000); const to = clean(a.to, 200, true) || ctx.user.email; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to || '')) throw bad('Write an email address.');
    if (!mailOn()) throw bad('Email is not set up yet.');
    try { await sendMail(to, 'Blue Cench email works', `Hello ${ctx.user.name},\n\nThis is a test from your Blue Cench server. People can now reset their password by email.`); } catch (e) { throw bad('It was not sent: ' + e.message); }
    return { to };
  },
  // What is happening this moment. The dashboard asks every few seconds while the Server page is open.
  async adminLive(ctx) {
    staff(ctx, true); const t = performance.now(), m = await one('select count(*)::int n from (select at from messages order by id desc limit 5000) x where at > $1', [Date.now() - 60000]), db = performance.now() - t;
    return { devices: connections(), perMinute: m.n, calls: (await one('select count(*)::int n from calls where status = $1', ['active'])).n, db: Math.round(db * 10) / 10, memory: process.memoryUsage().rss, up: Math.floor(process.uptime()), load: os.loadavg()[0] / os.cpus().length, database: dbKind };
  },
  async clearProblems(ctx) { staff(ctx, true); await q('delete from problems'); return { ok: true }; },
  async backupTicket(ctx, a) {
    staff(ctx, true); await limit('backup:' + ctx.uid, 10, 3600000); if (!(await checkPassword(String(a.password || ''), ctx.user.pass))) throw bad('That password is not right.');
    for (const [k, v] of tickets) if (v.until < Date.now()) tickets.delete(k); const id = secret(24); tickets.set(id, { uid: ctx.uid, until: Date.now() + 60000, secret: await lockWith(a.password) }); await audit(ctx, 'Downloaded a full backup'); return { ticket: id };
  },
  async adStats(ctx) {
    staff(ctx); const d = Math.floor(Date.now() / DAY) - 29, s = await one(`select count(*) filter (where kind = 'view')::int views, count(*) filter (where kind = 'click')::int clicks, count(distinct user_id)::int people from ad_events where day >= $1`, [d]);
    return { on: (await setting('adson'))?.on !== false, ...s, items: await q(`select a.id, p.title, a.status, count(*) filter (where e.kind = 'view')::int views, count(*) filter (where e.kind = 'click')::int clicks from ads a join products p on p.id = a.product left join ad_events e on e.ad_id = a.id group by a.id, p.title order by a.at desc limit 30`) };
  },
  async setAds(ctx, a) { staff(ctx, true); await setSetting('adson', { on: !!a.on }); await audit(ctx, a.on ? 'Turned promotions on' : 'Turned promotions off'); return { ok: true }; },
  async adminStats(ctx) {
    staff(ctx, true);
    const t = Date.now(), day = new Date().setUTCHours(0, 0, 0, 0);
    const s = await one(`select (select count(*)::int from users) as "users", (select count(*)::int from users where last_seen > $1) as "active", (select count(*)::int from users where online_until > $2) as "online",
      (select count(*)::int from users where created_at >= $3) as "today", (select count(*)::int from users where created_at > $4) as "week", (select count(*)::int from users where created_at > $5) as "month",
      (select count(*)::int from posts) as "posts", (select count(*)::int from convs where kind = 'group') as "groups", (select count(*)::int from messages where kind not in ('system','call')) as "messages", (select count(*)::int from stories) as "stories",
      (select count(*)::int from calls) as "calls", (select count(*)::int from calls where answered_at > 0) as "answered", (select coalesce(sum(size), 0)::bigint from media) as "storage", pg_database_size(current_database()) as "dbsize"`, [t - DAY, t, day, t - 7 * DAY, t - 30 * DAY]);
    const per = async (table, col, w = '') => { const r = await q(`select ((${col} - $1) / 86400000)::int d, count(*)::int n from ${table} where ${col} >= $1 ${w} group by 1`, [day - 29 * DAY]); const a = Array(30).fill(0); for (const x of r) if (a[x.d] !== undefined) a[x.d] = x.n; return a; };
    s.mine = (await one(`select count(*)::int n from follows f join users u on u.id = f.a where f.b = $1 and f.status = 'ok' and not u.banned`, [ctx.uid])).n;
    return { stats: s, from: day - 29 * DAY, series: { users: await per('users', 'created_at'), messages: await per('messages', 'at', `and kind not in ('system','call')`), posts: await per('posts', 'at') },
      health: { uptime: Math.round(process.uptime()), memory: process.memoryUsage().rss, connections: connections(), database: dbKind, redis: redisOn, mail: mailOn(), turn: calls.iceServers('x').relay } };
  },
  async adminUsers(ctx, a) {
    staff(ctx);
    const off = Math.max(0, a.offset | 0), t = '%' + likeEsc(clean(a.q, 60, true).toLowerCase().replace(/^@/, '')) + '%';
    const r = await q(`select ${CARD('u')} || jsonb_build_object('role', u.role, 'num', u.num, 'source', u.source, 'online', u.online_until > (extract(epoch from now()) * 1000)::bigint, 'banned', u.banned, 'joined', u.created_at, 'seen', u.last_seen, 'followers', u.followers, 'posts', (select count(*)::int from posts where user_id = u.id), 'reports', (select count(*)::int from reports where kind = 'user' and target = u.id)) c
      from users u where (u.username || ' ' || lower(u.name) || ' ' || u.num) like $1 and ($3 = '' or ($3 = 'banned' and u.banned) or ($3 = 'staff' and u.role <> 'user') or ($3 = 'tick' and u.verified) or ($3 = 'online' and u.online_until > (extract(epoch from now()) * 1000)::bigint)) order by u.created_at desc limit 31 offset $2`, [t, off, String(a.filter || '')]);
    return { items: r.slice(0, 30).map((x) => x.c), next: r.length > 30 ? off + 30 : null };
  },
  // Only the owner hands out ticks. A new tick also shows the account to more people for a week.
  async adminVerify(ctx, a) { staff(ctx, true); await more.giveTick(ctx, String(a.userId), !!a.on, false); return { ok: true }; },
  async adminGold(ctx, a) { staff(ctx, true); await more.giveTick(ctx, String(a.userId), !!a.on, true); return { ok: true }; },
  async adminPeople(ctx) {
    staff(ctx, true); const t = Date.now();
    return { online: (await q(`select ${CARD('u')} || jsonb_build_object('num', u.num) c from users u where u.online_until > $1 and not u.banned order by u.last_seen desc limit 60`, [t])).map((x) => x.c),
      fresh: (await q(`select ${CARD('u')} || jsonb_build_object('num', u.num, 'joined', u.created_at, 'source', u.source, 'online', u.online_until > $1) c from users u order by u.created_at desc limit 12`, [t])).map((x) => x.c),
      sources: await q(`select source, count(*)::int n from users where source <> '' group by 1 order by 2 desc`),
      ticks: await one(`select count(*) filter (where verified and not gold)::int blue, count(*) filter (where gold)::int gold, count(*) filter (where pro_until > $1)::int pro from users`, [t]),
      money: await q(`select currency, sum(amount)::float "total", sum(amount) filter (where done_at > $1)::float "month", count(*)::int n from pro_requests where status = 'paid' group by 1 order by 2 desc`, [t - 30 * DAY]),
      waiting: (await one(`select count(*)::int n from pro_requests where status = 'waiting'`)).n };
  },
  async adminExport(ctx) { staff(ctx, true); await audit(ctx, 'Exported the account list'); return { items: await q(`select num, username, name, role, verified, gold, banned, source, followers, created_at joined, last_seen seen from users order by created_at limit 100000`) }; },
  async adminBan(ctx, a) {
    staff(ctx); const u = await target(ctx, a.userId);
    await q('update users set banned = $2 where id = $1', [u.id, !!a.on]);
    if (a.on) { await q('delete from sessions where user_id = $1', [u.id]); emit(u.id, { t: 'logout', sid: '*' }); }
    await audit(ctx, a.on ? 'Suspended' : 'Restored', '@' + u.username, clean(a.reason, 200, true));
    return { ok: true };
  },
  async adminSetRole(ctx, a) {
    staff(ctx, true);
    if (!['user', 'moderator', 'founder'].includes(a.role)) throw bad('Unknown role.');
    const u = await one('select * from users where id = $1', [String(a.userId)]);
    if (!u || u.id === ctx.uid) throw forbidden('Ask another founder to change your role.');
    if (u.banned) throw bad('Restore this account first.');
    await q('update users set role = $2 where id = $1', [u.id, a.role]); await audit(ctx, 'Changed role to ' + a.role, '@' + u.username); emit(u.id, { t: 'badges' });
    return { ok: true };
  },
  async adminRemove(ctx, a) { staff(ctx, true); const u = await target(ctx, a.userId); await account.removeUser(u.id); await audit(ctx, 'Deleted account', '@' + u.username); return { ok: true }; },
  async reports(ctx) {
    staff(ctx);
    return { items: await q(`select r.id, r.kind, r.target, r.reason, r.preview, r.at, coalesce(u.username, 'deleted') "by" from reports r left join users u on u.id = r.by_id where r.open order by r.at desc limit 100`) };
  },
  async resolveReport(ctx, a) {
    staff(ctx);
    const r = await one('update reports set open = false where id = $1 and open returning *', [String(a.id)]);
    if (!r) return { ok: true };
    if (a.remove) {
      if (r.kind === 'post') { const p = await one('select media from posts where id = $1', [r.target]); if (p) await posts.dropPost(r.target, p); }
      else if (r.kind === 'comment') await posts.deleteComment(r.target);
      else if (r.kind === 'message') { const m = await one(`update messages set deleted = true, text = '', data = '{}' where id = $1 returning conv_id`, [Number(r.target) || 0]); if (m) emit(await chat.memberIds(m.conv_id), { t: 'conv', conv: m.conv_id, reload: true }); }
      else throw bad('Open the account or group to act on it.');
    }
    await audit(ctx, a.remove ? 'Removed reported ' + r.kind : 'Dismissed report', r.preview.slice(0, 80), r.reason);
    return { ok: true };
  },
  async auditLog(ctx, { before }) { staff(ctx, true); const r = await q('select * from audit where id < $1 order by id desc limit 51', [before || Number.MAX_SAFE_INTEGER]); return { items: r.slice(0, 50), next: r.length > 50 ? r[49].id : null }; },
};
const OPEN = account.open;
const ALL = Object.assign(Object.create(null), account.methods, people.methods, posts.methods, stories.methods, chat.methods, calls.methods, more.methods, general, admin);

export async function call(method, ctx, args) {
  const open = Object.hasOwn(OPEN, method) && OPEN[method], fn = open || ALL[method];
  if (typeof fn !== 'function') throw notFound('Unknown action.');
  if (!open && !ctx.uid) throw new AppError('unauthorized', 'Please log in again.');
  return fn(ctx, args && typeof args === 'object' && !Array.isArray(args) ? args : {});
}
