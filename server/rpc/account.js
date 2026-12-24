import crypto from 'node:crypto';
import { q, one, tx } from '../db.js';
import { emit } from '../hub.js';
import { mailOn, sendMail } from '../mail.js';
import { capsOf } from '../media.js';
import { AppError, bad, forbidden, notFound, rid, sha, secret, hashPassword, checkPassword, clean, limit, DAY } from '../util.js';
import { claimMedia, pushKey, PUSH_HOSTS, notify, unnotify, tick, isPro, CARD, deco } from './shared.js';
import { leaveAllGroups } from './chat.js';

export const SESSION_TTL = 60 * DAY;
export const USERNAME = /^(?!.*\.\.)[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/;
const RESERVED = new Set(['admin', 'administrator', 'root', 'support', 'help', 'api', 'system', 'null', 'undefined', 'settings', 'founder', 'bluecench', 'blue.cench']);
const uname = (s) => String(s || '').trim().toLowerCase().replace(/^@/, '');
const email = (s) => { s = String(s || '').trim().toLowerCase(); if (s && (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) || s.length > 200)) throw bad('That email address does not look right.'); return s || null; };
const pwOk = (p) => { if (typeof p !== 'string' || p.length < 8 || p.length > 200) throw bad('Your password needs at least 8 characters.'); return p; };
const taken = (e) => { if (/users_username_key/.test(e.message)) return new AppError('conflict', 'That username is not available.'); if (/users_email_key/.test(e.message)) return new AppError('conflict', 'That email address is already used by another account.'); return e; };
export const SOURCES = ['lucky', 'friend', 'whatsapp', 'instagram', 'tiktok', 'youtube', 'school', 'search', 'other'];
const newNum = () => String(200000000 + crypto.randomInt(800000000));
// A birthday stays private. It is only used to check the age.
export function birthday(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')), d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || d.getUTCDate() !== +m[3] || d.getUTCMonth() !== +m[2] - 1 || +m[1] < 1900 || d > new Date()) throw bad('Enter your real birthday.');
  const n = new Date(), age = n.getUTCFullYear() - +m[1] - (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate()) ? 1 : 0);
  if (age < 13) throw forbidden('You must be at least 13 years old to use Blue Cench.');
  return s;
}
export const PREFS = { lastSeen: 'all', receipts: true, whoMessage: 'all', whoCall: 'all', whoGroup: 'all', discoverable: true, sound: 'chime', alerts: { likes: true, comments: true, follows: true, stories: true, groups: true } };

export async function meView(uid) {
  const u = await one(`select u.*, (select count(*)::int from posts where user_id = u.id) posts from users u where id = $1`, [uid]);
  return {
    id: u.id, username: u.username, name: u.name, avatar: u.avatar, verified: tick(u), pro: isPro(u), proUntil: Number(u.pro_until), caps: capsOf(isPro(u)), links: u.links, num: u.num, deco: u.deco, born: u.born && new Date(u.born).toISOString().slice(0, 10), private: u.private, bio: u.bio, website: u.website, cover: u.cover, kind: u.kind, biz: u.biz,
    email: u.email, emailOk: u.email_ok, role: u.role, admin: u.role !== 'user', prefs: { ...PREFS, ...u.prefs }, codesLeft: u.recovery.length,
    posts: u.posts, followers: u.followers, following: u.following, joined: u.created_at,
  };
}
async function session(ctx, uid) {
  const token = secret();
  await q('insert into sessions (id, user_id, at, last_at, ua, ip) values ($1,$2,$3,$3,$4,$5)', [sha(token), uid, Date.now(), clean(ctx.ua, 200, true), ctx.ip]);
  ctx.setCookie(token);
}
async function newCodes(uid) {
  const codes = Array.from({ length: 8 }, () => rid(10).replace(/^(.{5})/, '$1-'));
  await q('update users set recovery = $2 where id = $1', [uid, JSON.stringify(codes.map((c) => sha(uid + c)))]);
  return codes;
}
async function verifyMail(ctx, u) {
  if (!u.email || !mailOn()) return false;
  const t = secret(24);
  await q('insert into tokens values ($1,$2,$3,$4)', [sha(t), u.id, 'verify', Date.now() + 2 * DAY]);
  await sendMail(u.email, 'Confirm your email for Blue Cench', `Hello ${u.name},\n\nOpen this link to confirm your email address:\n${ctx.origin}/#/verify/${t}\n\nIt works for 2 days. If you did not create a Blue Cench account, ignore this message.`);
  return true;
}
const mine = async (ctx, pw) => {
  await limit('pw:' + ctx.uid, 8, 600000);
  const u = await one('select * from users where id = $1', [ctx.uid]);
  if (!(await checkPassword(pw, u.pass))) throw bad('Your current password is wrong.');
  return u;
};

export const open = {
  async ping() {
    return { app: 'blue-cench', version: 2, firstRun: !(await one('select 1 from users limit 1')), mail: mailOn(), push: pushKey() };
  },
  // The sign-up steps ask this while the person types.
  async checkName(ctx, a) {
    await limit('name:' + ctx.ip, 200, 600000);
    const u = uname(a.username);
    if (!USERNAME.test(u)) return { ok: false, why: 'Use 3 to 30 letters, numbers, dots or underscores.' };
    const free = async (x) => USERNAME.test(x) && !RESERVED.has(x) && !(await one('select 1 from users where username = $1', [x]));
    if (await free(u)) return { ok: true };
    const ideas = []; for (const x of [u + '_', u + crypto.randomInt(10, 99), u + '.' + crypto.randomInt(100, 999), 'its.' + u, u + 'rw']) if (ideas.length < 3 && (await free(x))) ideas.push(x);
    return { ok: false, why: 'That username is taken.', ideas };
  },
  async checkBirthday(_ctx, a) { birthday(a.born); return { ok: true }; },
  async signup(ctx, a) {
    await limit('signup:' + ctx.ip, 20, 3600000);
    const first = !(await one('select 1 from users limit 1'));
    // The first account becomes the founder, so a stranger must not be able to take it on a public address.
    if (first && !ctx.local && a.setupCode !== process.env.SETUP_CODE_NOW) throw forbidden('This is the first account, which becomes the founder. Enter the setup code shown in the server window.');
    const username = uname(a.username), name = clean(a.name, 50, true) || username;
    if (!USERNAME.test(username)) throw bad('Usernames have 3 to 30 characters: letters, numbers, dots and underscores.');
    if (RESERVED.has(username) && !first) throw new AppError('conflict', 'That username is not available.');
    const born = a.born ? birthday(a.born) : null, source = SOURCES.includes(a.source) ? a.source : '';
    const pass = await hashPassword(pwOk(a.password)), id = rid();
    for (let i = 0; ; i++) try {
      await q('insert into users (id, username, name, email, pass, role, verified, gold, created_at, last_seen, num, born, source) values ($1,$2,$3,$4,$5,$6,$7,$7,$8,$8,$9,$10,$11)', [id, username, name, email(a.email), pass, first ? 'founder' : 'user', first, Date.now(), newNum(), born, source]);
      break;
    } catch (e) { if (i < 20 && /users_num_key/.test(e.message)) continue; throw taken(e); }
    const codes = await newCodes(id);
    await session(ctx, id);
    await verifyMail(ctx, await one('select * from users where id = $1', [id])).catch((e) => console.error('mail:', e.message));
    // The owner sees new people arrive live, and new people are shown the owner's account and can choose to follow it.
    emit((await q(`select id from users where role = 'founder' and id <> $1`, [id])).map((u) => u.id), { t: 'newuser' });
    const owner = (await one(`select ${CARD('u')} c from users u where gold and not banned and id <> $1 order by (role = 'founder') desc, created_at limit 1`, [id]))?.c || null;
    return { me: await meView(id), codes, owner };
  },
  async login(ctx, a) {
    const who = uname(a.username);
    await limit('login:' + ctx.ip + ':' + who, 8, 600000);
    await limit('login:' + ctx.ip, 60, 600000);
    let u = await one('select * from users where username = $1 or (email = $1 and email_ok) or num = $2', [who, who.replace(/[\s-]/g, '')]);
    if (!u) { const same = await q('select * from users where lower(name) = lower($1) limit 2', [clean(a.username, 50, true)]); if (same.length === 1) u = same[0]; } // the name others see also works when only one person has it
    if (!(await checkPassword(a.password, u?.pass)) || !u) throw new AppError('unauthorized', 'Wrong username or password. Accounts on the website and in the app on a computer are separate.');
    if (u.banned) throw forbidden('This account has been suspended.');
    await session(ctx, u.id);
    return { me: await meView(u.id) };
  },
  // Same answer whether or not the account exists, so nobody can test which emails are registered.
  async forgot(ctx, a) {
    await limit('forgot:' + ctx.ip, 5, 3600000);
    if (!mailOn()) return { mail: false };
    const who = uname(a.username), u = await one('select * from users where (username = $1 or email = $1) and email_ok', [who]);
    if (u) {
      const t = secret(24);
      await q('insert into tokens values ($1,$2,$3,$4)', [sha(t), u.id, 'reset', Date.now() + 3600000]);
      sendMail(u.email, 'Reset your Blue Cench password', `Hello ${u.name},\n\nOpen this link to choose a new password:\n${ctx.origin}/#/reset/${t}\n\nIt works for 1 hour. If you did not ask for this, ignore this message.`).catch((e) => console.error('mail:', e.message));
    }
    return { mail: true };
  },
  async resetPassword(ctx, a) {
    await limit('reset:' + ctx.ip, 10, 3600000);
    const pass = await hashPassword(pwOk(a.password));
    let u;
    if (a.token) {
      const t = await one(`delete from tokens where id = $1 and kind = 'reset' returning *`, [sha(a.token)]);
      if (!t || t.expires < Date.now()) throw bad('That reset link has expired. Ask for a new one.');
      u = await one('select * from users where id = $1', [t.user_id]);
    } else {
      u = await one('select * from users where username = $1', [uname(a.username)]);
      const h = u && sha(u.id + String(a.code || '').trim().toLowerCase());
      if (!u || !u.recovery.includes(h)) throw bad('That username and recovery code do not match.');
      await q('update users set recovery = recovery - $2::text where id = $1', [u.id, h]);
    }
    if (u.banned) throw forbidden('This account has been suspended.');
    await q('update users set pass = $2 where id = $1', [u.id, pass]);
    await q('delete from sessions where user_id = $1', [u.id]);
    emit(u.id, { t: 'logout', sid: '*' });
    await session(ctx, u.id);
    return { me: await meView(u.id) };
  },
  async verifyEmail(ctx, { token }) {
    await limit('verify:' + ctx.ip, 20, 3600000);
    const t = await one(`delete from tokens where id = $1 and kind = 'verify' returning *`, [sha(token)]);
    if (!t || t.expires < Date.now()) throw bad('That link has expired. Ask for a new one in Settings.');
    await q('update users set email_ok = true where id = $1', [t.user_id]);
    return { ok: true };
  },
};

export const methods = {
  me: (ctx) => meView(ctx.uid),
  async logout(ctx) {
    await q('delete from sessions where id = $1', [ctx.sid]);
    emit(ctx.uid, { t: 'logout', sid: ctx.sid });
    ctx.setCookie('');
    return { ok: true };
  },
  async sessions(ctx) {
    const r = await q('select id, at, last_at, ua, ip from sessions where user_id = $1 order by last_at desc', [ctx.uid]);
    return { items: r.map((s) => ({ ...s, id: s.id.slice(0, 16), current: s.id === ctx.sid })) };
  },
  async endSession(ctx, { id }) {
    const r = await q('delete from sessions where user_id = $1 and left(id, 16) = $2 and id <> $3 returning id', [ctx.uid, String(id), ctx.sid]);
    for (const s of r) emit(ctx.uid, { t: 'logout', sid: s.id });
    return { ok: true };
  },
  async updateProfile(ctx, a) {
    const p = {};
    if ('name' in a && !(p.name = clean(a.name, 50, true))) throw bad('Please enter a name.');
    if ('username' in a) {
      p.username = uname(a.username);
      if (!USERNAME.test(p.username)) throw bad('Usernames have 3 to 30 characters: letters, numbers, dots and underscores.');
      if (RESERVED.has(p.username) && p.username !== ctx.user.username && ctx.user.role !== 'founder') throw new AppError('conflict', 'That username is not available.');
    }
    const pro = isPro(ctx.user);
    if ('bio' in a) p.bio = clean(a.bio, pro ? 400 : 150);
    if (Array.isArray(a.links)) {
      const l = a.links.slice(0, 5).map((x) => ({ t: clean(x?.t, 30, true), u: clean(x?.u, 200, true) })).filter((x) => x.u); if (l.length && !pro) throw forbidden('More links come with Cench Pro.');
      for (const x of l) { let h; try { h = new URL(x.u); } catch {} if (!h || !['http:', 'https:'].includes(h.protocol)) throw bad('Each link must start with http:// or https://'); x.t = x.t || h.hostname.replace(/^www\./, ''); } p.links = JSON.stringify(l);
    }
    if ('website' in a) { p.website = clean(a.website, 100, true); if (p.website && !/^https?:\/\/[^\s]+$/i.test(p.website)) throw bad('The website must start with http:// or https://'); }
    if (a.emoji) { // a designed emoji instead of a photo: e:<background>:<emoji>
      const e = String(a.emoji.e || ''); if (!/\p{Extended_Pictographic}/u.test(e) || [...e].length > 8 || !/^g([1-9]|1[0-6])$/.test(a.emoji.bg)) throw bad('Choose an emoji.');
      p.avatar = 'e:' + a.emoji.bg + ':' + e;
    } else if ('avatar' in a) p.avatar = a.avatar === null ? null : (await claimMedia(ctx.uid, [{ id: a.avatar }], 1, 'public', ['image']))[0].id;
    if ('cover' in a) p.cover = a.cover === null ? null : (await claimMedia(ctx.uid, [{ id: a.cover }], 1, 'public', ['image']))[0].id;
    if (a.deco && typeof a.deco === 'object') p.deco = JSON.stringify(deco(ctx.user.deco, a.deco, pro));
    if ('private' in a) p.private = !!a.private;
    const keys = Object.keys(p);
    if (keys.length) try { await q(`update users set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [ctx.uid, ...keys.map((k) => p[k])]); } catch (e) { throw taken(e); }
    if (ctx.user.private && p.private === false) {
      const w = await q(`update follows set status = 'ok' where b = $1 and status = 'pending' returning a`, [ctx.uid]);
      if (w.length) await q(`update users u set following = (select count(*) from follows where a = u.id and status = 'ok') where id = any($1::text[])`, [w.map((x) => x.a)]);
      await q(`update users set followers = (select count(*) from follows where b = $1 and status = 'ok') where id = $1`, [ctx.uid]);
      for (const f of w) { await unnotify('r:' + f.a + ':' + ctx.uid); await notify(f.a, ctx.uid, 'accept', { key: 'a:' + ctx.uid + ':' + f.a }); }
    }
    return meView(ctx.uid);
  },
  async setPrefs(ctx, a) {
    const cur = { ...PREFS, ...ctx.user.prefs };
    const choice = { lastSeen: ['all', 'none'], whoMessage: ['all', 'following'], whoCall: ['all', 'following'], whoGroup: ['all', 'following'], sound: ['chime', 'pop', 'drop', 'bell', 'marimba', 'bubble', 'space', 'drum', 'off'] };
    for (const [k, v] of Object.entries(a)) {
      if (choice[k]?.includes(v)) cur[k] = v;
      else if (k === 'alerts' && v && typeof v === 'object') { cur.alerts = { ...PREFS.alerts, ...cur.alerts }; for (const x of Object.keys(PREFS.alerts)) if (x in v) cur.alerts[x] = !!v[x]; }
      else if (['receipts', 'discoverable'].includes(k)) cur[k] = !!v;
      else if (k === 'goal') cur.goal = Math.min(1e9, Math.max(1, Math.floor(Number(v)) || 150));
      else if (k === 'quiet') { const n = (x, hi) => Math.min(hi, Math.max(0, Math.round(Number(x) || 0))); cur.quiet = { on: !!v?.on, from: n(v?.from, 1439), to: n(v?.to, 1439), tz: Math.min(840, Math.max(-840, Math.round(Number(v?.tz) || 0))) }; }
    }
    await q('update users set prefs = $2 where id = $1', [ctx.uid, JSON.stringify(cur)]);
    return meView(ctx.uid);
  },
  // Everything this account wrote, as one file for its owner.
  async myData(ctx) {
    await limit('data:' + ctx.uid, 5, 3600000); const { codesLeft, ...me } = await meView(ctx.uid), L = 50000;
    return { made: new Date().toISOString(), account: me, following: (await q('select u.username from follows f join users u on u.id = f.b where f.a = $1', [ctx.uid])).map((x) => x.username), followers: (await q('select u.username from follows f join users u on u.id = f.a where f.b = $1', [ctx.uid])).map((x) => x.username),
      posts: await q('select id, caption, tags, location, at from posts where user_id = $1 order by at', [ctx.uid]), comments: await q('select post_id, text, at from comments where user_id = $1 order by at', [ctx.uid]), stories: await q('select id, text, at from stories where user_id = $1 order by at', [ctx.uid]),
      messages: await q('select conv_id chat, kind, text, at from messages where from_id = $1 and not deleted order by id desc limit ' + L, [ctx.uid]) };
  },
  async changePassword(ctx, { oldPassword, newPassword }) {
    pwOk(newPassword);
    await mine(ctx, oldPassword);
    await q('update users set pass = $2 where id = $1', [ctx.uid, await hashPassword(newPassword)]);
    for (const s of await q('delete from sessions where user_id = $1 and id <> $2 returning id', [ctx.uid, ctx.sid])) emit(ctx.uid, { t: 'logout', sid: s.id });
    return { ok: true };
  },
  async recoveryCodes(ctx, { password }) { await mine(ctx, password); return { codes: await newCodes(ctx.uid) }; },
  async setEmail(ctx, a) {
    await mine(ctx, a.password);
    try { await q('update users set email = $2, email_ok = false where id = $1', [ctx.uid, email(a.email)]); } catch (e) { throw taken(e); }
    let sent = false;
    try { sent = await verifyMail(ctx, await one('select * from users where id = $1', [ctx.uid])); } catch (e) { console.error('mail:', e.message); }
    return { me: await meView(ctx.uid), sent };
  },
  async deleteAccount(ctx, { password }) {
    const u = await mine(ctx, password);
    if (u.role === 'founder' && (await one(`select count(*)::int n from users where role = 'founder'`)).n === 1 && (await one('select count(*)::int n from users')).n > 1) throw forbidden('You are the only founder. Make another account a founder first.');
    await removeUser(ctx.uid);
    ctx.setCookie('');
    return { ok: true };
  },
  async pushOn(ctx, { sub }) {
    let host = '';
    try { const u = new URL(sub.endpoint); if (u.protocol === 'https:') host = u.hostname; } catch {}
    if (!PUSH_HOSTS.test(host) || !sub.keys?.p256dh || !sub.keys?.auth) throw bad('This browser gave a push address we do not support.');
    await q('insert into push_subs values ($1,$2,$3,$4) on conflict (endpoint) do update set user_id = excluded.user_id, sub = excluded.sub', [sub.endpoint.slice(0, 600), ctx.uid, JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } }), Date.now()]);
    return { ok: true };
  },
  async pushOff(ctx, { endpoint }) { await q('delete from push_subs where endpoint = $1 and user_id = $2', [String(endpoint), ctx.uid]); return { ok: true }; },
};

export async function removeUser(uid) {
  await leaveAllGroups(uid);
  await tx(async (t) => {
    await t.q(`update users u set followers = greatest(0, followers - 1) where exists (select 1 from follows where a = $1 and b = u.id and status = 'ok')`, [uid]);
    await t.q(`update users u set following = greatest(0, following - 1) where exists (select 1 from follows where b = $1 and a = u.id and status = 'ok')`, [uid]);
    await t.q('update posts p set like_count = greatest(0, like_count - 1) where exists (select 1 from post_likes where user_id = $1 and post_id = p.id)', [uid]);
    await t.q('update comments c set like_count = greatest(0, like_count - 1) where exists (select 1 from comment_likes where user_id = $1 and comment_id = c.id)', [uid]);
    const ps = await t.q('select distinct post_id from comments where user_id = $1', [uid]);
    await t.q(`delete from convs where kind = 'dm' and dm_key like '%' || $1 || '%'`, [uid]);
    await t.q('delete from messages where from_id = $1', [uid]);
    await t.q('delete from users where id = $1', [uid]);
    await t.q('update posts p set comment_count = (select count(*) from comments where post_id = p.id) where id = any($1::text[])', [ps.map((x) => x.post_id)]);
  });
  emit(uid, { t: 'logout', sid: '*' });
}
export { notFound };
