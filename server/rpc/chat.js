import { q, one, tx } from '../db.js';
import { emit } from '../hub.js';
import { AppError, bad, notFound, forbidden, rid, secret, clean, mentionsOf, likeEsc, limit } from '../util.js';
import { CARD, VIS, RING, NOBLOCK, isBlocked, claimMedia, notify, push, away, audit, isPro } from './shared.js';
import { giftFor } from './more.js';
import { newCard, playCard } from './cards.js';

const MAX_MEMBERS = 256;
const RANK = { member: 0, moderator: 1, admin: 2, owner: 3 };
export const PERMS = { send: 'all', info: 'admins', add: 'admins', pin: 'moderators', call: 'all' };
const NEED = { all: 0, moderators: 1, admins: 2 };

export async function member(ctx, convId) {
  const c = await one(`select c.*, m.role, m.cleared, m.last_read, m.muted_until, m.pinned, m.look, m.archived,
      case when c.kind = 'dm' then (select user_id from members where conv_id = c.id and user_id <> $1) end other
    from members m join convs c on c.id = m.conv_id where m.conv_id = $2 and m.user_id = $1`, [ctx.uid, String(convId)]);
  if (!c) throw notFound('This conversation does not exist, or you are not in it.');
  c.perms = { ...PERMS, ...c.perms };
  return c;
}
const may = (c, what) => c.kind === 'dm' || RANK[c.role] >= NEED[c.perms[what]];
const mustGroup = (c) => { if (c.kind !== 'group') throw bad('That only works in a group.'); };
export const memberIds = async (convId) => (await q('select user_id from members where conv_id = $1', [convId])).map((r) => r.user_id);
const canReach = async (from, to, pref) => {
  const u = await one(`select u.prefs, exists (select 1 from follows where a = u.id and b = $1 and status = 'ok') fol from users u where u.id = $2 and not u.banned and ${NOBLOCK('u', '$1')}`, [from, to]);
  return !!u && (u.prefs[pref] !== 'following' || u.fol);
};
export { canReach };

// ---------- how a message looks to one person ----------
const MSG = `m.id, m.conv_id "convId", ${CARD('u')} "from", m.kind, m.text, m.data, m.at, m.edited, m.expires, m.deleted, m.client_id "clientId",
  case when m.reply_to is not null then (select jsonb_build_object('id', r.id, 'from', ru.username, 'kind', r.kind, 'text', case when r.deleted then '' else left(r.text, 120) end, 'deleted', r.deleted) from messages r left join users ru on ru.id = r.from_id where r.id = m.reply_to) end reply,
  coalesce((select jsonb_agg(jsonb_build_object('emoji', e, 'users', us) order by mn) from (select emoji e, jsonb_agg(user_id) us, min(at) mn from reactions where msg_id = m.id group by emoji) z), '[]') reactions,
  exists (select 1 from pins where msg_id = m.id) pinned`;
const MFROM = 'from messages m left join users u on u.id = m.from_id';
async function dress(me, rows) {
  for (const m of rows) {
    if (!m.from?.id) m.from = { id: '', username: 'deleted', name: 'Deleted account' };
    if (m.kind === 'post') {
      const p = await one(`select p.id, p.media->0 media, left(p.caption, 90) caption, ${CARD('u')} "user" from posts p join users u on u.id = p.user_id where p.id = $2 and ${VIS('u', '$1')}`, [me, m.data.ref]);
      m.post = p || null;
    } else if (m.kind === 'story') {
      const s = await one(`select s.id, s.media, s.bg, s.text, s.expires, ${CARD('u')} "owner" from stories s join users u on u.id = s.user_id where s.id = $2 and ${VIS('u', '$1')}`, [me, m.data.ref]);
      m.story = s ? { ...s, expired: s.expires <= Date.now() } : null;
    }
  }
  return rows;
}
const oneMsg = async (me, id) => (await dress(me, await q(`select ${MSG} ${MFROM} where m.id = $1`, [id])))[0];
export const previewOf = (m) => m.deleted ? 'Message deleted' : ({ image: m.data?.once ? 'View once photo' : 'Photo', video: m.data?.once ? 'View once video' : 'Video', file: 'File: ' + (m.data?.name || ''), voice: 'Voice note', post: 'Shared a post', story: 'Replied to a story', note: 'Replied to a note', product: 'Shared a product', location: 'Location', sticker: 'Sticker ' + m.text, gift: 'Sent a gift', card: { poll: 'Poll: ', list: 'List: ', event: 'Event: ', dice: 'Rolled ' + (m.data?.got || []).toString(), coin: m.data?.got ? 'Coin: heads' : 'Coin: tails', pick: 'Picked: ' + (m.data?.opts?.[m.data?.got] || ''), xo: 'Tic-tac-toe', four: 'Four in a row' }[m.data?.type] + (['poll', 'list', 'event'].includes(m.data?.type) ? m.text : ''), drop: 'Large file: ' + (m.data?.name || ''),
  call: m.data?.kind === 'video' ? 'Video call' : 'Voice call', system: sysText(m) }[m.kind] || m.text) + (['image', 'video', 'story'].includes(m.kind) && m.text ? ': ' + m.text : '');
function sysText({ data: d }) {
  const w = (d.who || []).join(', ');
  if (d.act === 'timer') return d.s ? `${d.by} turned on disappearing messages` : `${d.by} turned off disappearing messages`;
  return ({ create: `${d.by} created the group`, add: `${d.by} added ${w}`, remove: `${d.by} removed ${w}`, leave: `${d.by} left`, join: `${d.by} joined`, title: `${d.by} named the group "${d.title}"`, info: `${d.by} updated the group details`,
    photo: `${d.by} changed the group photo`, perms: `${d.by} changed the group permissions`, role: `${d.by} made ${w} ${d.role === 'member' ? 'a regular member' : 'an ' + d.role}`.replace('an moderator', 'a moderator').replace('an owner', 'the owner') })[d.act] || '';
}
export async function post(convId, fromId, kind, text, data = {}, { replyTo = null, clientId = null, silent = false } = {}) {
  const id = await tx(async (t) => {
    const r = await t.one(`insert into messages (conv_id, from_id, kind, text, data, reply_to, at, client_id, expires) values ($1,$2,$3,$4,$5,$6,$7,$8, case when $3 = 'system' then 0 else coalesce((select case when timer > 0 then $7::bigint + timer * 1000::bigint else 0 end from convs where id = $1), 0) end) returning id`, [convId, fromId, kind, text, JSON.stringify(data), replyTo, Date.now(), clientId]);
    await t.q('update convs set last_id = greatest(last_id, $2), last_at = $3 where id = $1', [convId, r.id, Date.now()]);
    await t.q('update members set hidden = false where conv_id = $1 and hidden', [convId]);
    if (fromId && kind !== 'system') await t.q('update members set last_read = $3, last_delivered = $3 where conv_id = $1 and user_id = $2', [convId, fromId, r.id]);
    return r.id;
  });
  const m = await oneMsg(fromId, id), to = await memberIds(convId);
  // posts and stories depend on who is looking, so each person asks for their own copy
  emit(to, { t: 'msg', conv: convId, msg: ['post', 'story'].includes(kind) ? { ...m, post: undefined, story: undefined, fetch: true } : m });
  if (!silent) alertAway(convId, fromId, m, to).catch((e) => console.error('push:', e.message));
  return m;
}
async function alertAway(convId, fromId, m, to) {
  const c = await one('select kind, title from convs where id = $1', [convId]);
  const named = new Set(c.kind === 'group' && m.kind === 'text' ? (await q('select id from users where username = any($1::text[])', [mentionsOf(m.text)])).map((x) => x.id) : []);
  const mem = await q('select user_id, muted_until from members where conv_id = $1 and user_id <> $2', [convId, fromId || '']);
  for (const x of mem) if (named.has(x.user_id)) await notify(x.user_id, fromId, 'gmention', { text: c.title + ': ' + m.text.slice(0, 80), link: '#/messages/' + convId });
  const quiet = (p) => { const z = p?.quiet; if (!z?.on) return false; const m = (Math.floor(Date.now() / 60000) + (z.tz | 0) + 14400) % 1440; return z.from <= z.to ? m >= z.from && m < z.to : m >= z.from || m < z.to; };
  const sh = new Set((await q('select id, prefs from users where id = any($1::text[])', [mem.map((x) => x.user_id)])).filter((u) => quiet(u.prefs)).map((u) => u.id));
  const list = away(mem.filter((x) => !sh.has(x.user_id)).filter((x) => x.muted_until < Date.now() || named.has(x.user_id) || m.data?.ann).map((x) => x.user_id));
  if (list.length && m.kind !== 'system' && m.kind !== 'call') await push(list, { title: c.kind === 'group' ? `${m.from.name} in ${c.title}` : m.from.name, body: previewOf(m).slice(0, 140), url: '/#/messages/' + convId, tag: convId });
}
const sys = (ctx, convId, act, d = {}) => post(convId, ctx.uid, 'system', '', { act, by: ctx.user.username, ...d }, { silent: true });
const changed = async (convId, extra = []) => emit([...await memberIds(convId), ...extra], { t: 'conv', conv: convId });

// ---------- conversations ----------
async function convView(ctx, id) {
  const c = await member(ctx, id);
  const ms = await q(`select ${CARD('u')} c, m.role, m.at, m.last_read, m.last_delivered, u.online_until, u.last_seen, u.prefs from members m join users u on u.id = m.user_id where m.conv_id = $1 order by array_position(array['owner','admin','moderator','member'], m.role), lower(u.name)`, [c.id]);
  const mine = ms.find((m) => m.c.id === ctx.uid);
  const hideRead = mine.prefs.receipts === false;
  const members = ms.map((m) => ({ ...m.c, role: m.role, joined: m.at, read: m.c.id !== ctx.uid && (hideRead || m.prefs.receipts === false) ? 0 : m.last_read, delivered: m.last_delivered,
    ...(m.prefs.lastSeen === 'none' || mine.prefs.lastSeen === 'none' ? {} : { online: m.online_until > Date.now(), seen: m.last_seen }) }));
  const pins = await dress(ctx.uid, await q(`select ${MSG} from pins p join messages m on m.id = p.msg_id left join users u on u.id = m.from_id where p.conv_id = $1 and m.id > $2 and not m.deleted order by p.at desc limit 20`, [c.id, c.cleared]));
  const v = { id: c.id, kind: c.kind, title: c.title, about: c.about, photo: c.photo, perms: c.perms, public: c.public, timer: c.timer, archived: c.archived, role: c.role, muted: c.muted_until > Date.now() ? c.muted_until : 0, pinned: c.pinned, look: c.look, members, pins, at: c.at,
    call: (await one('select id, kind from calls where conv_id = $1 and ended_at = 0 order by at desc limit 1', [c.id])) };
  if (c.kind === 'dm') {
    const o = await one(`select ${CARD('u')} || jsonb_build_object('ring', case when ${VIS('u', '$1')} then ${RING('u', '$1')} else 0 end, 'banned', u.banned) c, not ${NOBLOCK('u', '$1')} blocked, exists (select 1 from blocks where a = $1 and b = u.id) mine from users u where u.id = $2`, [ctx.uid, c.other]);
    if (!o) return { ...v, user: { id: '', username: 'deleted', name: 'Deleted account' }, blocked: true };
    v.user = o.c; v.blocked = o.blocked || o.c.banned; v.iBlocked = o.mine;
    if (o.blocked) for (const m of v.members) { delete m.online; delete m.seen; }
  } else v.can = { send: may(c, 'send'), info: may(c, 'info'), add: may(c, 'add'), pin: may(c, 'pin'), call: may(c, 'call') };
  if (c.kind === 'group' && RANK[c.role] >= 2) v.invite = c.invite;
  return v;
}
export async function dmWith(ctx, userId) {
  if (userId === ctx.uid) throw bad('You cannot message yourself.');
  const key = [ctx.uid, String(userId)].sort().join(':');
  const ex = await one('select id from convs where dm_key = $1', [key]);
  if (ex) return ex.id;
  if (!(await one(`select 1 from users u where u.id = $2 and not u.banned and ${NOBLOCK('u', '$1')}`, [ctx.uid, userId]))) throw notFound('This account does not exist.');
  if (!(await canReach(ctx.uid, userId, 'whoMessage'))) throw forbidden('This person only accepts messages from people they follow.');
  const t = Date.now(), id = rid();
  await tx(async (d) => {
    const r = await d.one(`insert into convs (id, kind, dm_key, created_by, at, last_at) values ($1,'dm',$2,$3,$4,$4) on conflict (dm_key) do nothing returning id`, [id, key, ctx.uid, t]);
    if (r) for (const u of [ctx.uid, userId]) await d.q('insert into members (conv_id, user_id, at, hidden) values ($1,$2,$3,true)', [id, u, t]);
  });
  return (await one('select id from convs where dm_key = $1', [key])).id;
}
async function addable(ctx, ids) {
  ids = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter((x) => x !== ctx.uid);
  const ok = [], no = [];
  for (const id of ids) ((await canReach(ctx.uid, id, 'whoGroup')) ? ok : no).push(id);
  return { ok, no: no.length };
}
const names = async (ids) => (await q('select username from users where id = any($1::text[])', [ids])).map((x) => x.username);
const myMsg = async (ctx, id) => { const m = await one('select * from messages where id = $1 and from_id = $2 and not deleted', [Number(id) || 0, ctx.uid]); if (!m) throw forbidden('You can only change your own messages.'); await member(ctx, m.conv_id); return m; };
const theMsg = async (ctx, id) => { const m = await one('select * from messages where id = $1', [Number(id) || 0]); if (!m) throw notFound('That message is gone.'); const c = await member(ctx, m.conv_id); if (m.id <= c.cleared) throw notFound('That message is gone.'); return { m, c }; };
const update = async (m) => emit(await memberIds(m.conv_id), { t: 'msgup', conv: m.conv_id, msg: await oneMsg(m.from_id, m.id) });

async function removeMember(convId, uid) {
  await q('delete from members where conv_id = $1 and user_id = $2', [convId, uid]);
  const left = await q(`select user_id, role from members where conv_id = $1 order by array_position(array['owner','admin','moderator','member'], role), at`, [convId]);
  if (!left.length) return q('delete from convs where id = $1', [convId]);
  if (!left.some((m) => m.role === 'owner')) await q(`update members set role = 'owner' where conv_id = $1 and user_id = $2`, [convId, left[0].user_id]);
}
export async function leaveAllGroups(uid) {
  for (const c of await q(`select c.id from members m join convs c on c.id = m.conv_id and c.kind = 'group' where m.user_id = $1`, [uid])) { await removeMember(c.id, uid); await changed(c.id); }
}

export const methods = {
  async convs(ctx) {
    const r = await q(`select c.id, c.kind, c.title, c.photo, c.last_at "lastAt", m.pinned, m.archived, m.muted_until muted, m.last_read "lastRead",
        case when c.kind = 'dm' then (select ${CARD('u')} || jsonb_build_object('online', u.online_until > $2 and u.prefs->>'lastSeen' is distinct from 'none' and ${NOBLOCK('u', '$1')}) from members o join users u on u.id = o.user_id where o.conv_id = c.id and o.user_id <> $1) end "user",
        (select jsonb_build_object('id', l.id, 'kind', l.kind, 'text', left(l.text, 100), 'data', l.data, 'deleted', l.deleted, 'mine', l.from_id = $1, 'by', lu.username) from messages l left join users lu on lu.id = l.from_id where l.id = c.last_id and l.id > m.cleared) last,
        (select count(*)::int from (select 1 from messages x where x.conv_id = c.id and x.id > greatest(m.last_read, m.cleared) and x.from_id is distinct from $1 and x.kind <> 'system' and not x.deleted limit 100) z) unread
      from members m join convs c on c.id = m.conv_id where m.user_id = $1 and not m.hidden order by m.pinned desc, c.last_at desc limit 200`, [ctx.uid, Date.now()]);
    return { items: r.map(({ last, ...c }) => ({ ...c, muted: c.muted > Date.now(), user: c.kind === 'dm' ? c.user || { id: '', username: 'deleted', name: 'Deleted account' } : undefined, preview: last ? previewOf(last).slice(0, 100) : '', mine: !!last?.mine && last.kind !== 'system', by: last && last.kind !== 'system' && c.kind === 'group' && !last.mine ? last.by : '', lastId: last?.id || 0 })) };
  },
  conv: (ctx, { id }) => convView(ctx, id),
  async openDm(ctx, a) {
    const u = a.userId || (await one('select id from users where username = $1', [String(a.username || '').toLowerCase()]))?.id;
    if (!u) throw notFound('This account does not exist.');
    return { id: await dmWith(ctx, u) };
  },
  async messages(ctx, a) {
    const c = await member(ctx, a.convId), n = 40;
    const base = `select ${MSG} ${MFROM} where m.conv_id = $1 and m.id > $2 and not exists (select 1 from hidden_messages h where h.msg_id = m.id and h.user_id = $3)`, p = [c.id, c.cleared, ctx.uid];
    if (a.after) { const r = await q(`${base} and m.id > $4 order by m.id limit 201`, [...p, a.after]); return { items: await dress(ctx.uid, r.slice(0, 200)), more: r.length > 200 }; }
    if (a.around) {
      const old = await q(`${base} and m.id <= $4 order by m.id desc limit 21`, [...p, a.around]), nw = await q(`${base} and m.id > $4 order by m.id limit 21`, [...p, a.around]);
      return { items: await dress(ctx.uid, [...old.slice(0, 20).reverse(), ...nw.slice(0, 20)]), next: old.length > 20 ? old[19].id : null, newer: nw.length > 20 };
    }
    const r = await q(`${base} and m.id < $4 order by m.id desc limit ${n + 1}`, [...p, a.before || Number.MAX_SAFE_INTEGER]);
    return { items: await dress(ctx.uid, r.slice(0, n).reverse()), next: r.length > n ? r[n - 1].id : null };
  },
  async message(ctx, { id }) { const { m } = await theMsg(ctx, id); return oneMsg(ctx.uid, m.id); },
  async send(ctx, a) {
    const clientId = a.clientId ? clean(a.clientId, 40, true) : null;
    if (clientId) { // a retry after a lost connection must not send twice
      const d = await one('select id from messages where from_id = $1 and client_id = $2', [ctx.uid, clientId]);
      if (d) return oneMsg(ctx.uid, d.id);
    }
    await limit('msg:' + ctx.uid, 90, 60000, 'You are sending messages very fast. Wait a moment.');
    const c = await member(ctx, a.convId || (await dmWith(ctx, a.userId)));
    if (c.kind === 'dm') {
      if (!c.other || (await isBlocked(ctx.uid, c.other))) throw forbidden('You cannot message this account.');
      if (!(await one('select 1 from messages where conv_id = $1 and from_id = $2 limit 1', [c.id, c.other])) && !(await canReach(ctx.uid, c.other, 'whoMessage'))) throw forbidden('This person only accepts messages from people they follow.');
    } else if (!may(c, 'send')) throw forbidden('Only admins can send messages in this group.');
    let text = clean(a.text, 4000), data = {}, kind = String(a.kind || 'text');
    if (kind === 'text') { if (!text) throw bad('Write something first.'); }
    else if (['image', 'video', 'file', 'voice'].includes(kind)) {
      const [m] = await claimMedia(ctx.uid, [a.media], 1, 'c:' + c.id, kind === 'voice' ? ['audio'] : [kind]);
      const { row, src, ...media } = m;
      data = { media, size: row.size };
      if (kind === 'file') { data.name = row.name || 'file'; data.mime = row.mime; }
      if (kind === 'voice') { text = ''; data.dur = Math.min(3600, Math.max(0, Number(src.dur) || row.dur)); data.peaks = (Array.isArray(src.peaks) ? src.peaks : []).slice(0, 64).map((x) => Math.min(100, Math.max(0, Math.round(Number(x) || 0)))); }
    } else if (kind === 'post') {
      if (!(await one(`select 1 from posts p join users u on u.id = p.user_id where p.id = $2 and ${VIS('u', '$1')}`, [ctx.uid, String(a.ref)]))) throw notFound('This post is no longer available.');
      data = { ref: a.ref };
    } else if (kind === 'story') {
      if (!(await one(`select 1 from stories s join users u on u.id = s.user_id where s.id = $2 and ${VIS('u', '$1')}`, [ctx.uid, String(a.ref)]))) throw notFound('That story is gone.');
      data = { ref: a.ref };
    } else if (kind === 'note') {
      const n = await one('select text from notes where user_id = $1 and expires > $2', [c.other || '', Date.now()]);
      if (!n) throw notFound('That note has expired.');
      if (!text) throw bad('Write something first.');
      data = { note: n.text };
    } else if (kind === 'sticker') { if (!text || [...text].length > 12) throw bad('Choose a sticker.'); }
    else if (kind === 'card') { data = newCard(ctx.uid, a.card, c.kind === 'dm' ? c.other : null); text = data.q || ''; }
    else if (kind === 'gift') { text = clean(a.text, 200); data = { gift: await giftFor(ctx, c.kind === 'dm' ? c.other : null, String(a.gift)) }; }
    // A file of any size. Only its name is stored here; the file goes straight from one device to the other.
    else if (kind === 'drop') { const size = Math.floor(Number(a.size) || 0); if (!(size > 0 && size <= 2 ** 40)) throw bad('That file is empty or too big.'); text = ''; data = { name: clean(a.name, 160, true).replace(/[\\/:*?"<>|]/g, '_') || 'file', size, mime: clean(a.mime, 80, true) }; }
    else if (kind === 'location') {
      const lat = Number(a.lat), lng = Number(a.lng);
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw bad('That location is not valid.');
      data = { lat: +lat.toFixed(5), lng: +lng.toFixed(5) };
    } else throw bad('Unknown message type.');
    let replyTo = null;
    if (a.replyTo) replyTo = (await one('select id from messages where id = $1 and conv_id = $2', [Number(a.replyTo) || 0, c.id]))?.id || null;
    if (a.announce && c.kind === 'group' && kind === 'text') { if (RANK[c.role] < 2) throw forbidden('Only admins can send announcements.'); data.ann = true; }
    if (kind === 'text' && ['confetti', 'hearts', 'fire', 'snow', 'stars', 'bubbles', 'shake', 'big', 'ink'].includes(a.fx)) data.fx = a.fx;
    if (a.once && ['image', 'video'].includes(kind)) { if (c.kind !== 'dm') throw bad('View once works in chats with one person.'); data.once = true; text = ''; }
    if (kind === 'post') await q('update posts set shares = shares + 1 where id = $1', [a.ref]);
    return post(c.id, ctx.uid, kind, text, data, { replyTo, clientId });
  },
  async forward(ctx, a) {
    const { m } = await theMsg(ctx, a.id);
    if (m.deleted || ['system', 'call', 'drop', 'gift', 'card'].includes(m.kind) || m.data?.once) throw bad('That message cannot be forwarded.');
    const to = [...new Set(Array.isArray(a.to) ? a.to.map(String) : [])].slice(0, 10);
    if (!to.length) throw bad('Choose who to send it to.');
    for (const convId of to) {
      const c = await member(ctx, convId);
      if (c.kind === 'dm' ? (await isBlocked(ctx.uid, c.other || '')) : !may(c, 'send')) throw forbidden('You cannot send messages in one of those chats.');
      const data = { ...m.data, fwd: true };
      if (data.media) { // same stored file, with its own permission for the new chat
        const copy = async (old) => { const n = rid(20); const r = await one('insert into media (id, owner, key, mime, name, size, w, h, dur, scope, at) select $2, $3, key, mime, name, size, w, h, dur, $4, $5 from media where id = $1 returning id', [old, n, ctx.uid, 'c:' + c.id, Date.now()]); if (!r) throw notFound('That file is gone.'); return n; };
        data.media = { ...data.media, id: await copy(data.media.id) };
        if (data.media.poster) data.media.poster = await copy(data.media.poster);
      }
      await post(c.id, ctx.uid, m.kind, m.text, data);
    }
    return { sent: to.length };
  },
  async cardAct(ctx, a) {
    const { m, c } = await theMsg(ctx, a.id); await limit('card:' + ctx.uid, 120, 60000);
    if (m.kind !== 'card' || m.deleted) throw notFound(); if (c.kind === 'dm' && (await isBlocked(ctx.uid, c.other || ''))) throw forbidden();
    await tx(async (t) => { const r = await t.one('select data from messages where id = $1 for update', [m.id]); playCard(r.data, ctx.uid, ctx.user.name, a.v); await t.q('update messages set data = $2 where id = $1', [m.id, JSON.stringify(r.data)]); });
    await update(m); return { ok: true };
  },
  // A photo for one look: the file is deleted the moment the other person opens it.
  async openOnce(ctx, a) {
    const { m } = await theMsg(ctx, a.id); if (!m.data?.once || !m.data.media) throw notFound('This was already opened.'); if (m.from_id === ctx.uid) throw bad('Only the other person can open this.');
    const r = await one(`update messages set data = (data - 'media') || jsonb_build_object('opened', $2::bigint) where id = $1 and data ? 'media' returning id`, [m.id, Date.now()]); if (!r) throw notFound('This was already opened.');
    await q('delete from media where id = any($1::text[])', [[m.data.media.id, m.data.media.poster].filter(Boolean)]); await update(m); return { ok: true };
  },
  async setTimer(ctx, a) {
    const c = await member(ctx, a.id); if (!may(c, 'info')) throw forbidden('Only admins can change this.'); const s = [0, 60, 3600, 86400, 604800, 2592000].includes(a.seconds) || (process.env.NO_LIMITS === '1' && a.seconds === 2) ? a.seconds : 0;
    await q('update convs set timer = $2 where id = $1', [c.id, s]); await sys(ctx, c.id, 'timer', { s }); await changed(c.id); return { ok: true };
  },
  // ---------- later: messages that send themselves, and reminders ----------
  async later(ctx, a) {
    const c = await member(ctx, a.convId), at = Math.floor(Number(a.at) || 0), text = clean(a.text, 4000); if (!(at > Date.now() - 5000 && at < Date.now() + 366 * 864e5)) throw bad('Choose a time in the future.');
    if ((await one('select count(*)::int n from laters where user_id = $1', [ctx.uid])).n >= (isPro(ctx.user) ? 500 : 100)) throw bad('You have too many planned messages and reminders. Remove one first.');
    let msg = null; if (a.msgId) { const { m } = await theMsg(ctx, a.msgId); msg = m.id; } else if (!text) throw bad('Write something first.');
    const id = rid(); await q('insert into laters (id, user_id, conv_id, kind, text, msg_id, at, made) values ($1,$2,$3,$4,$5,$6,$7,$8)', [id, ctx.uid, c.id, msg ? 'remind' : 'send', msg ? '' : text, msg, at, Date.now()]); return { id };
  },
  async laters(ctx) { return { items: await q(`select l.id, l.conv_id "convId", l.kind, l.at, case when l.kind = 'send' then l.text else left(m.text, 120) end text, case when c.kind = 'group' then c.title else (select u.name from members x join users u on u.id = x.user_id where x.conv_id = c.id and x.user_id <> $1 limit 1) end title from laters l join convs c on c.id = l.conv_id left join messages m on m.id = l.msg_id where l.user_id = $1 order by l.at limit 100`, [ctx.uid]) }; },
  async dropLater(ctx, a) { await q('delete from laters where id = $1 and user_id = $2', [String(a.id), ctx.uid]); return { ok: true }; },
  // ---------- saved messages and a chat with yourself ----------
  async star(ctx, a) { const { m } = await theMsg(ctx, a.id); if (a.on) await q('insert into starred values ($1,$2,$3) on conflict do nothing', [ctx.uid, m.id, Date.now()]); else await q('delete from starred where user_id = $1 and msg_id = $2', [ctx.uid, m.id]); return { ok: true }; },
  async starred(ctx) { return { items: await dress(ctx.uid, await q(`select ${MSG}, case when c.kind = 'group' then c.title end chat from starred s join messages m on m.id = s.msg_id join members mm on mm.conv_id = m.conv_id and mm.user_id = $1 join convs c on c.id = m.conv_id left join users u on u.id = m.from_id where s.user_id = $1 and not m.deleted and m.id > mm.cleared order by s.at desc limit 200`, [ctx.uid])) }; },
  async selfChat(ctx) {
    const key = 'self:' + ctx.uid, ex = await one('select id from convs where dm_key = $1', [key]); if (ex) return ex; const id = rid(), t = Date.now();
    await tx(async (d) => { const r = await d.one(`insert into convs (id, kind, title, about, dm_key, created_by, at, last_at) values ($1,'group','My notes','Only you can see this chat.',$2,$3,$4,$4) on conflict (dm_key) do nothing returning id`, [id, key, ctx.uid, t]); if (r) await d.q(`insert into members (conv_id, user_id, role, at) values ($1,$2,'owner',$3)`, [id, ctx.uid, t]); });
    return one('select id from convs where dm_key = $1', [key]);
  },
  async chatStats(ctx, a) {
    const c = await member(ctx, a.id), tz = Math.min(840, Math.max(-840, a.tz | 0)) * 60000, base = `from messages m where m.conv_id = $1 and m.id > $2 and not m.deleted and m.kind not in ('system','call')`;
    const who = await q(`select ${CARD('u')} "user", count(*)::int n ${base.replace('from messages m', 'from messages m join users u on u.id = m.from_id')} group by u.id order by 2 desc limit 10`, [c.id, c.cleared]);
    const kinds = await q(`select m.kind, count(*)::int n ${base} group by 1 order by 2 desc`, [c.id, c.cleared]), hours = Array(24).fill(0); for (const r of await q(`select ((m.at + $3) / 3600000 % 24)::int hr, count(*)::int n ${base} group by 1`, [c.id, c.cleared, tz])) hours[r.hr] = r.n;
    const days = new Set((await q(`select distinct ((m.at + $3) / 86400000)::int d ${base}`, [c.id, c.cleared, tz])).map((r) => r.d)), today = Math.floor((Date.now() + tz) / 864e5); let streak = 0; for (let d = days.has(today) ? today : today - 1; days.has(d); d--) streak++;
    const f = await one(`select min(m.at) at, count(*)::int n ${base}`, [c.id, c.cleared]); return { who, kinds, hours, streak, days: days.size, first: f.at, total: f.n };
  },
  async editMessage(ctx, a) {
    const m = await myMsg(ctx, a.id), text = clean(a.text, 4000);
    if (!['text', 'image', 'video'].includes(m.kind)) throw bad('That message cannot be edited.');
    const pro = isPro(ctx.user); if (Date.now() - m.at > (pro ? 7 : 1) * 86400000) throw bad(pro ? 'Messages can be edited for 7 days.' : 'Messages can be edited for 24 hours. With Cench Pro it is 7 days.');
    if (!text && m.kind === 'text') throw bad('Write something first.');
    await q('update messages set text = $2, edited = $3 where id = $1', [m.id, text, Date.now()]);
    await update(m);
    return oneMsg(ctx.uid, m.id);
  },
  async deleteMessage(ctx, a) {
    const { m, c } = await theMsg(ctx, a.id);
    if (!a.forAll) { await q('insert into hidden_messages values ($1,$2) on conflict do nothing', [ctx.uid, m.id]); emit(ctx.uid, { t: 'msghide', conv: c.id, id: m.id }); return { ok: true }; }
    if (m.kind === 'system') throw forbidden();
    if (m.from_id !== ctx.uid) {
      const their = (await one('select role from members where conv_id = $1 and user_id = $2', [c.id, m.from_id || '']))?.role || 'member';
      if (c.kind !== 'group' || RANK[c.role] < 1 || RANK[their] >= RANK[c.role]) throw forbidden('You cannot delete this message for everyone.');
    }
    await q(`update messages set deleted = true, text = '', data = '{}' where id = $1`, [m.id]);
    await q('delete from pins where msg_id = $1', [m.id]); await q('delete from reactions where msg_id = $1', [m.id]);
    if (m.data.media) await q('delete from media where id = any($1::text[])', [[m.data.media.id, m.data.media.poster].filter(Boolean)]);
    await update(m);
    return { ok: true };
  },
  async react(ctx, a) {
    const { m, c } = await theMsg(ctx, a.id), e = clean(a.emoji, 12, true);
    if (m.deleted || m.kind === 'system') throw bad('You cannot react to that message.');
    if (c.kind === 'dm' && (await isBlocked(ctx.uid, c.other || ''))) throw forbidden();
    if (e && !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(e)) throw bad('Choose an emoji.');
    if (e) await q('insert into reactions values ($1,$2,$3,$4) on conflict (msg_id, user_id) do update set emoji = excluded.emoji, at = excluded.at', [m.id, ctx.uid, e, Date.now()]);
    else await q('delete from reactions where msg_id = $1 and user_id = $2', [m.id, ctx.uid]);
    await update(m);
    return { ok: true };
  },
  async pinMessage(ctx, a) {
    const { m, c } = await theMsg(ctx, a.id);
    if (!may(c, 'pin')) throw forbidden('You do not have permission to pin messages here.');
    if (a.on) { if (m.deleted || m.kind === 'system') throw bad('That message cannot be pinned.'); await q('insert into pins values ($1,$2,$3,$4) on conflict do nothing', [c.id, m.id, ctx.uid, Date.now()]); }
    else await q('delete from pins where msg_id = $1', [m.id]);
    await update(m); await changed(c.id);
    return { ok: true };
  },
  async groupMedia(ctx, a) {
    const c = await member(ctx, a.convId), kinds = a.kind === 'files' ? ['file'] : ['image', 'video'];
    const r = await q(`select ${MSG} ${MFROM} where m.conv_id = $1 and m.id > $2 and m.id < $3 and not m.deleted and m.kind = any($4::text[]) order by m.id desc limit 31`, [c.id, c.cleared, a.before || Number.MAX_SAFE_INTEGER, kinds]);
    return { items: r.slice(0, 30), next: r.length > 30 ? r[29].id : null };
  },
  async messageOn(ctx, a) { const c = await member(ctx, a.convId); return { id: (await one('select id from messages where conv_id = $1 and id > $2 and at >= $3 and not deleted order by id limit 1', [c.id, c.cleared, Math.floor(Number(a.at) || 0)]))?.id || null }; },
  async searchMessages(ctx, a) {
    const c = await member(ctx, a.convId), t = clean(a.q, 80, true).toLowerCase();
    if (t.length < 2) return { items: [] };
    return { items: await q(`select ${MSG} ${MFROM} where m.conv_id = $1 and m.id > $2 and not m.deleted and m.kind <> 'system' and lower(m.text) like $3 and not exists (select 1 from hidden_messages h where h.msg_id = m.id and h.user_id = $4) order by m.id desc limit 50`, [c.id, c.cleared, '%' + likeEsc(t) + '%', ctx.uid]) };
  },
  async markRead(ctx, a) {
    const r = await one('update members m set last_read = greatest(last_read, x.id), last_delivered = greatest(last_delivered, x.id) from (select least($3::bigint, last_id) id from convs where id = $1) x where m.conv_id = $1 and m.user_id = $2 and m.last_read < x.id returning m.last_read id', [String(a.convId), ctx.uid, Number(a.id) || 0]);
    if (r) {
      emit(ctx.uid, { t: 'badges' });
      const hide = ctx.user.prefs.receipts === false;
      const to = (await q(`select m.user_id from members m join users u on u.id = m.user_id where m.conv_id = $1 and m.user_id <> $2 and coalesce((u.prefs->>'receipts')::boolean, true)`, [String(a.convId), ctx.uid])).map((x) => x.user_id);
      emit(to, { t: hide ? 'dlv' : 'read', conv: a.convId, uid: ctx.uid, id: r.id });
    }
    return { ok: true };
  },
  // called when messages reach a device, open chat or not
  async delivered(ctx, a) {
    const r = await q(`update members m set last_delivered = c.last_id from convs c where c.id = m.conv_id and m.user_id = $1 and m.last_delivered < c.last_id and ($2::text is null or c.id = $2) returning c.id, c.last_id`, [ctx.uid, a.convId || null]);
    for (const x of r) emit((await memberIds(x.id)).filter((u) => u !== ctx.uid), { t: 'dlv', conv: x.id, uid: ctx.uid, id: x.last_id });
    return { ok: true };
  },
  async setConv(ctx, a) {
    const c = await member(ctx, a.id), set = {};
    if ('mute' in a) set.muted_until = a.mute === 'always' ? 9e15 : a.mute ? Date.now() + Math.min(Number(a.mute) || 0, 366 * 86400000) : 0;
    if ('pinned' in a) {
      if (a.pinned && (await one('select count(*)::int n from members where user_id = $1 and pinned', [ctx.uid])).n >= 10) throw bad('You can pin up to 10 chats.');
      set.pinned = !!a.pinned;
    }
    if ('archived' in a) { set.archived = !!a.archived; if (a.archived) set.pinned = false; }
    if ('look' in a) {
      const l = a.look || {}, o = {}, hex = /^#[0-9a-f]{6}$/i;
      if (/^w[0-9]{1,2}$/.test(l.wall) && !(/^w2/.test(l.wall) && l.wall !== 'w2' && !(Number(ctx.user.pro_until) > Date.now()))) o.wall = l.wall;
      if (hex.test(l.accent)) o.accent = l.accent;
      if (['round', 'soft', 'square'].includes(l.shape)) o.shape = l.shape;
      set.look = JSON.stringify(o);
    }
    if (a.clear) { set.cleared = c.last_id; set.last_read = c.last_id; set.hidden = c.kind === 'dm'; }
    const k = Object.keys(set);
    if (k.length) await q(`update members set ${k.map((x, i) => `${x} = $${i + 3}`).join(', ')} where conv_id = $1 and user_id = $2`, [c.id, ctx.uid, ...k.map((x) => set[x])]);
    emit(ctx.uid, { t: 'conv', conv: c.id });
    return { ok: true };
  },
  // ---------- groups ----------
  async createGroup(ctx, a) {
    await limit('group:' + ctx.uid, 20, 86400000);
    const title = clean(a.title, 60, true);
    if (!title) throw bad('Give the group a name.');
    const { ok, no } = await addable(ctx, a.members);
    if (ok.length + 1 > MAX_MEMBERS) throw bad(`Groups can have up to ${MAX_MEMBERS} people.`);
    const id = rid(), t = Date.now();
    const photo = a.photo ? (await claimMedia(ctx.uid, [{ id: a.photo }], 1, 'public', ['image']))[0].id : null;
    await tx(async (d) => {
      await d.q(`insert into convs (id, kind, title, about, photo, created_by, at, last_at) values ($1,'group',$2,$3,$4,$5,$6,$6)`, [id, title, clean(a.about, 300), photo, ctx.uid, t]);
      await d.q(`insert into members (conv_id, user_id, role, at) values ($1,$2,'owner',$3)`, [id, ctx.uid, t]);
      if (ok.length) await d.q('insert into members (conv_id, user_id, at) select $1, x, $3 from unnest($2::text[]) x', [id, ok, t]);
    });
    await sys(ctx, id, 'create');
    for (const u of ok) await notify(u, ctx.uid, 'gadd', { text: title, link: '#/messages/' + id });
    if (ok.length) push(away(ok), { title, body: `${ctx.user.name} added you to this group`, url: '/#/messages/' + id, tag: id }).catch(() => {});
    return { id, skipped: no };
  },
  async updateGroup(ctx, a) {
    const c = await member(ctx, a.id); mustGroup(c);
    if (('title' in a || 'about' in a || 'photo' in a) && !may(c, 'info')) throw forbidden('Only admins can change the group details.');
    if ('title' in a) { const t = clean(a.title, 60, true); if (!t) throw bad('Give the group a name.'); if (t !== c.title) { await q('update convs set title = $2 where id = $1', [c.id, t]); await sys(ctx, c.id, 'title', { title: t }); } }
    if ('about' in a && clean(a.about, 300) !== c.about) { await q('update convs set about = $2 where id = $1', [c.id, clean(a.about, 300)]); await sys(ctx, c.id, 'info'); }
    if ('photo' in a) { await q('update convs set photo = $2 where id = $1', [c.id, a.photo ? (await claimMedia(ctx.uid, [{ id: a.photo }], 1, 'public', ['image']))[0].id : null]); await sys(ctx, c.id, 'photo'); }
    if ('public' in a) { if (RANK[c.role] < 2) throw forbidden('Only admins can change this.'); await q('update convs set public = $2 where id = $1', [c.id, !!a.public]); }
    if ('perms' in a) {
      if (RANK[c.role] < 2) throw forbidden('Only admins can change permissions.');
      const p = { ...c.perms };
      for (const k of Object.keys(PERMS)) if (a.perms[k] in NEED) p[k] = a.perms[k];
      await q('update convs set perms = $2 where id = $1', [c.id, JSON.stringify(p)]); await sys(ctx, c.id, 'perms');
    }
    await changed(c.id);
    return convView(ctx, c.id);
  },
  async addMembers(ctx, a) {
    const c = await member(ctx, a.id); mustGroup(c);
    if (!may(c, 'add')) throw forbidden('Only admins can add people to this group.');
    const have = await memberIds(c.id), { ok, no } = await addable(ctx, (a.members || []).filter((x) => !have.includes(x)));
    if (have.length + ok.length > MAX_MEMBERS) throw bad(`Groups can have up to ${MAX_MEMBERS} people.`);
    if (ok.length) {
      await q('insert into members (conv_id, user_id, at, cleared, last_read) select $1, x, $3, $4, $4 from unnest($2::text[]) x on conflict do nothing', [c.id, ok, Date.now(), c.last_id]);
      for (const u of ok) await notify(u, ctx.uid, 'gadd', { text: c.title, link: '#/messages/' + c.id });
      await sys(ctx, c.id, 'add', { who: await names(ok) }); await changed(c.id);
    }
    return { added: ok.length, skipped: no };
  },
  async removeMember(ctx, a) {
    const c = await member(ctx, a.id); mustGroup(c);
    const t = await one('select m.role, u.username from members m join users u on u.id = m.user_id where conv_id = $1 and user_id = $2', [c.id, String(a.userId)]);
    if (!t || a.userId === ctx.uid) throw notFound('That person is not in this group.');
    if (RANK[c.role] < 1 || RANK[t.role] >= RANK[c.role]) throw forbidden('You cannot remove this person.');
    await removeMember(c.id, a.userId);
    await sys(ctx, c.id, 'remove', { who: [t.username] }); await changed(c.id, [a.userId]);
    return { ok: true };
  },
  async setRole(ctx, a) {
    const c = await member(ctx, a.id); mustGroup(c);
    if (!(a.role in RANK)) throw bad('Unknown role.');
    const t = await one('select m.role, u.username from members m join users u on u.id = m.user_id where conv_id = $1 and user_id = $2', [c.id, String(a.userId)]);
    if (!t || a.userId === ctx.uid) throw notFound('That person is not in this group.');
    const mine = RANK[c.role];
    if (mine < 2 || (mine < 3 && (RANK[t.role] >= mine || RANK[a.role] >= mine))) throw forbidden('You cannot change this role.');
    await tx(async (d) => {
      await d.q('update members set role = $3 where conv_id = $1 and user_id = $2', [c.id, a.userId, a.role]);
      if (a.role === 'owner') await d.q(`update members set role = 'admin' where conv_id = $1 and user_id = $2`, [c.id, ctx.uid]);
    });
    await sys(ctx, c.id, 'role', { who: [t.username], role: a.role }); await changed(c.id);
    return { ok: true };
  },
  async leaveGroup(ctx, a) {
    const c = await member(ctx, a.id); mustGroup(c);
    await sys(ctx, c.id, 'leave');
    await removeMember(c.id, ctx.uid); await changed(c.id, [ctx.uid]);
    return { ok: true };
  },
  async inviteLink(ctx, a) {
    const c = await member(ctx, a.id); mustGroup(c);
    if (RANK[c.role] < 2) throw forbidden('Only admins can manage the invite link.');
    const code = a.off ? null : a.reset || !c.invite ? secret(12) : c.invite;
    await q('update convs set invite = $2 where id = $1', [c.id, code]);
    return { invite: code };
  },
  async invite(ctx, { code }) {
    await limit('invite:' + ctx.uid, 60, 3600000);
    const c = await one('select c.id, c.title, c.about, c.photo, (select count(*)::int from members where conv_id = c.id) n, exists (select 1 from members where conv_id = c.id and user_id = $2) joined from convs c where c.invite = $1', [String(code), ctx.uid]);
    if (!c) throw notFound('This invite link is no longer valid.');
    return c;
  },
  async joinGroup(ctx, { code, id }) {
    const c = id ? await one('select c.id, (select count(*)::int from members where conv_id = c.id) n, exists (select 1 from members where conv_id = c.id and user_id = $2) joined from convs c where c.id = $1 and c.public', [String(id), ctx.uid]) : await methods.invite(ctx, { code });
    if (!c) throw notFound('This group is not open to everyone.');
    if (c.joined) return { id: c.id };
    if (c.n >= MAX_MEMBERS) throw bad('This group is full.');
    const last = (await one('select last_id from convs where id = $1', [c.id])).last_id;
    await q('insert into members (conv_id, user_id, at, cleared, last_read) values ($1,$2,$3,$4,$4) on conflict do nothing', [c.id, ctx.uid, Date.now(), last]);
    await sys(ctx, c.id, 'join', id ? { open: true } : {}); await changed(c.id);
    return { id: c.id };
  },
};
export async function typing(uid, convId) {
  const ms = await memberIds(String(convId));
  if (ms.includes(uid)) emit(ms.filter((x) => x !== uid), { t: 'typing', conv: convId, uid });
}
// Two people in one chat set up a direct connection for a large file.
const pairs = new Map();
export async function dropSignal(uid, m) {
  if (typeof m.to !== 'string' || JSON.stringify(m.data ?? null).length > 64000) return;
  const id = Number(m.msg) || 0, k = id + ':' + uid + ':' + m.to, t = Date.now();
  if (!(pairs.get(k) > t)) {
    const r = await one(`select x.from_id, (select count(*)::int from members where conv_id = x.conv_id and user_id = any($2::text[])) n from messages x where x.id = $1 and x.kind = 'drop' and not x.deleted`, [id, [uid, m.to]]);
    if (!r || r.n !== 2 || (r.from_id !== uid && r.from_id !== m.to)) return;
    pairs.set(k, t + 60000); if (pairs.size > 5000) for (const [a, x] of pairs) if (x < t) pairs.delete(a);
  }
  emit(m.to, { t: 'drop', msg: id, uid, from: String(m.from).slice(0, 40), peer: String(m.peer || '').slice(0, 40), data: m.data });
}
// Runs every few seconds: sends what is planned, reminds, and removes messages whose time is over.
export async function chatJobs() {
  const t = Date.now();
  for (const l of await q('delete from laters where id in (select id from laters where at <= $1 order by at limit 50) returning *', [t])) try {
    const user = await one('select * from users where id = $1 and not banned', [l.user_id]); if (!user) continue; const ctx = { uid: user.id, user };
    if (l.kind === 'send') await methods.send(ctx, { convId: l.conv_id, text: l.text, clientId: 'later-' + l.id });
    else { const m = l.msg_id && (await oneMsg(user.id, l.msg_id)); await notify(user.id, null, 'remind', { text: m && !m.deleted ? previewOf(m).slice(0, 140) : 'Open the chat', link: '#/messages/' + l.conv_id }); await push(away([user.id]), { title: 'Reminder', body: m ? previewOf(m).slice(0, 140) : 'Blue Cench', url: '/#/messages/' + l.conv_id, tag: 'r' + l.id }); }
  } catch (e) { if (!(e instanceof AppError)) throw e; await notify(l.user_id, null, 'remind', { text: 'A planned message was not sent: ' + e.message, link: '#/messages/' + l.conv_id }); }
  const old = await q('delete from messages where id in (select id from messages where expires > 0 and expires <= $1 limit 200) returning id, conv_id, data', [t]);
  for (const m of old) { if (m.data?.media) await q('delete from media where id = any($1::text[])', [[m.data.media.id, m.data.media.poster].filter(Boolean)]); emit(await memberIds(m.conv_id), { t: 'msghide', conv: m.conv_id, id: m.id }); }
}
export { AppError, audit };
