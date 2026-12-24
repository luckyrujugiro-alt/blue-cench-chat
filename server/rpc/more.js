// Business pages, promotions, statistics, achievements and announcements.
import { q, one, setting, setSetting } from '../db.js';
import { emit } from '../hub.js';
import { bad, notFound, forbidden, rid, clean, likeEsc, limit, DAY } from '../util.js';
import { CARD, VIS, NOBLOCK, audit, notify, isPro, MUSIC } from './shared.js';
import { picture } from './posts.js';
import { capsOf } from '../media.js';

const today = () => Math.floor(Date.now() / DAY);
const url = (s, what) => { s = clean(s, 200, true); if (s && !/^https?:\/\/[^\s]+$/i.test(s)) throw bad(`The ${what} must start with http:// or https://`); return s; };
const PROD = `jsonb_build_object('id', p.id, 'title', p.title, 'about', p.about, 'price', p.price, 'link', p.link, 'media', p.media, 'at', p.at, 'active', p.active, 'owner', ${CARD('u')} || jsonb_build_object('biz', u.biz)) v`;
const boss = (ctx) => { if (ctx.user.role !== 'founder') throw forbidden('Only the founder can do that.'); };
const biz = (ctx) => { if (ctx.user.kind !== 'business') throw forbidden('Turn on a business page in Settings first.'); };

// ---------- achievements: always worked out from the database, never sent by the app ----------
export const BADGES = [
  { key: 'f10', title: 'First circle', text: 'Reach 10 followers', goal: 10, of: 'followers' }, { key: 'f50', title: 'Growing voice', text: 'Reach 50 followers', goal: 50, of: 'followers' },
  { key: 'f100', title: 'Community 100', text: 'Reach 100 genuine followers and get the blue tick, free', goal: 100, of: 'genuine' },
  { key: 'chat', title: 'Active member', text: 'Send messages on 7 different days', goal: 7, of: 'days' }, { key: 'creator', title: 'Content creator', text: 'Share 10 posts', goal: 10, of: 'posts' },
  { key: 'biz', title: 'Verified business', text: 'Run a business page with a verified badge', goal: 1, of: 'biz' },
];
// A genuine follower is an active account, at least 3 days old, that has done something itself.
export async function progress(uid) {
  const r = await one(`select u.followers, (select count(*)::int from posts where user_id = u.id) posts, (u.kind = 'business' and (u.verified or u.gold))::int biz,
    (select count(distinct at / 86400000)::int from messages where from_id = u.id and kind not in ('system','call')) "days",
    (select count(*)::int from follows f join users a on a.id = f.a where f.b = u.id and f.status = 'ok' and not a.banned and a.created_at < $2 and (exists (select 1 from messages where from_id = a.id) or exists (select 1 from posts where user_id = a.id) or exists (select 1 from post_likes where user_id = a.id))) genuine
    from users u where id = $1`, [uid, Date.now() - Number(process.env.GENUINE_AGE_MS ?? 3 * DAY)]);
  for (const b of BADGES) if (r[b.of] >= b.goal && (await one('insert into awards (user_id, key, at) values ($1,$2,$3) on conflict do nothing returning key', [uid, b.key, Date.now()]))) { if (b.key === 'f100') await giveTick(null, uid, true, false); await notify(uid, null, 'award', { text: b.title, link: '#/rewards', key: 'aw:' + uid + ':' + b.key }); }
  const have = new Map((await q('select key, at, claim from awards where user_id = $1', [uid])).map((a) => [a.key, a]));
  return BADGES.map((b) => ({ ...b, now: Math.min(b.goal, r[b.of]), done: have.has(b.key), at: have.get(b.key)?.at || 0, claim: have.get(b.key)?.claim || null }));
}
// Ticks. Nobody can buy one. The account is also suggested to more people for 7 days, so the followers it gains are real.
export async function giveTick(ctx, uid, on, gold) {
  const old = await one('select * from users where id = $1', [uid]); if (!old) throw notFound('This account does not exist.');
  if (gold && !on && old.role === 'founder') throw forbidden('The founder keeps the golden tick.');
  if (!gold && !on && old.gold) throw bad('Take away the golden tick first.');
  if (gold) await q('update users set gold = $2 where id = $1', [uid, on]); else await q('update users set verified = $2 where id = $1', [uid, on]);
  if (on && !(gold ? old.gold : old.verified)) { await q('update users set boost_until = $2 where id = $1', [uid, Date.now() + 7 * DAY]); await notify(uid, null, 'tick', { text: gold ? 'gold' : 'blue', link: '#/u/' + old.username, key: 'tick:' + uid + (gold ? 'g' : 'b') }); }
  if (ctx) await audit(ctx, (on ? 'Gave' : 'Removed') + (gold ? ' the golden tick' : ' the blue tick'), '@' + old.username);
  emit(uid, { t: 'me' });
}
const PRO = async () => ({ save3: 0, save12: 0, trial: 0, phone: '', payName: '', ...(await setting('pro', () => ({ on: false, price: 0, currency: 'RWF', how: '' }))) });
const cents = (c) => (c === 'RWF' ? 1 : 100); // there are no parts of a franc
export const proPrice = (p, m) => Math.round(p.price * m * (1 - (m === 12 ? p.save12 : m === 3 ? p.save3 : 0) / 100) * cents(p.currency)) / cents(p.currency);
const addPro = async (uid, days, text) => { const t = Date.now(); await q('update users set pro_until = greatest(pro_until, $2) + $3 where id = $1', [uid, t, days * DAY]); await notify(uid, null, 'pro', { text, link: '#/pro', key: 'pro:' + uid + ':' + t }); emit(uid, { t: 'me' }); };
const months = (n) => (n === 1 ? '1 month' : n + ' months');
// Tells people once, three days before their Pro ends.
export async function proEnding() {
  const t = Date.now();
  for (const u of await q(`select id, pro_until from users where role <> 'founder' and pro_until between $1 and $1 + (case when pro_trial > 0 and pro_until <= pro_trial + $3 then 1 else 3 end) * $2::bigint and not exists (select 1 from notifs n where n.id = 'proend:' || users.id || ':' || pro_until) limit 200`, [t, DAY, 15 * DAY])) await notify(u.id, null, 'pro', { text: 'ends', link: '#/pro', key: 'proend:' + u.id + ':' + u.pro_until });
}
export const GIFTS = ['rose', 'heart', 'cake', 'drum', 'coffee', 'star', 'rocket', 'diamond', 'crown', 'present', 'tree', 'lion'];
export async function giftFor(ctx, to, key) { // gifts are free animations; the owner can also gift the tick and Pro
  if (GIFTS.includes(key)) return key;
  if (!['tick', 'pro'].includes(key) || ctx.user.role !== 'founder') throw bad('Choose a gift.');
  if (!to) throw bad('Send this gift in a chat with one person.');
  if (key === 'tick') await giveTick(ctx, to, true, false); else { await addPro(to, 30, months(1) + ', a gift from the owner'); await audit(ctx, 'Gifted 1 month of Pro', to); }
  return key;
}
export const badgesOf = async (uid) => (await q('select key from awards where user_id = $1 order by at', [uid])).map((x) => x.key);

export const methods = {
  async rewards(ctx) { return { items: await progress(ctx.uid) }; },
  async claimReward(ctx, { key }) {
    const b = (await progress(ctx.uid)).find((x) => x.key === key);
    if (key !== 'f100' || !b?.done) throw forbidden('This reward is not unlocked yet.');
    if (!b.claim) await q(`update awards set claim = 'waiting' where user_id = $1 and key = $2`, [ctx.uid, key]);
    return { ok: true };
  },
  async claims(ctx) { boss(ctx); return { items: (await q(`select ${CARD('u')} "user", a.key, a.at, a.claim, u.followers from awards a join users u on u.id = a.user_id where a.claim is not null order by (a.claim = 'waiting') desc, a.at desc limit 100`)) }; },
  async settleClaim(ctx, a) {
    boss(ctx); const claim = a.ok ? 'approved' : 'declined';
    const r = await one('update awards set claim = $3 where user_id = $1 and key = $2 and claim is not null returning user_id', [String(a.userId), String(a.key), claim]);
    if (!r) throw notFound();
    await notify(r.user_id, ctx.uid, 'claim', { text: a.ok ? 'approved' : 'declined', link: '#/rewards' }); await audit(ctx, 'Reward ' + claim, String(a.userId));
    return { ok: true };
  },
  // ---------- Cench Pro. Payments happen between the person and the owner; the app only records what the owner confirms ----------
  async pro(ctx) {
    const p = await PRO(), me = ctx.user, owner = me.role === 'founder', mine = await q(`select r.id, r.months, r.amount::float amount, r.currency, r.status, r.at, f.username "for" from pro_requests r left join users f on f.id = r.for_id where r.user_id = $1 order by r.at desc limit 12`, [ctx.uid]);
    return { ...p, how: p.on || owner ? p.how : '', phone: p.on || owner ? p.phone : '', payName: p.on || owner ? p.payName : '', plans: [1, 3, 12].map((m) => ({ months: m, price: proPrice(p, m), full: p.price * m, save: m === 12 ? p.save12 : m === 3 ? p.save3 : 0 })), caps: { free: capsOf(false), pro: capsOf(true) },
      active: isPro(me), onTrial: Number(me.pro_trial) > 0 && Number(me.pro_until) <= Number(me.pro_trial) + 15 * DAY, owner, until: Number(me.pro_until), num: me.num, trial: p.trial, canTry: p.on && p.trial > 0 && !Number(me.pro_trial) && !Number(me.pro_until) && !owner, waiting: mine.find((x) => x.status === 'waiting') || null, history: mine };
  },
  async setPro(ctx, a) {
    boss(ctx); const n = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
    const p = { on: !!a.on, price: Math.min(1e8, Math.max(0, Math.round((Number(a.price) || 0) * 100) / 100)), currency: clean(a.currency, 8, true).toUpperCase().replace(/[^A-Z]/g, '') || 'RWF', how: clean(a.how, 400), save3: n(a.save3, 80), save12: n(a.save12, 80), trial: n(a.trial, 14) };
    p.phone = String(a.phone || '').replace(/[\s-]/g, '').replace(/^\+?250(?=7)/, '0'); p.payName = clean(a.payName, 60, true);
    if (p.phone && !/^07[2389]\d{7}$/.test(p.phone)) throw bad('Enter a Rwandan mobile money number, like 078 000 0000.');
    if (p.phone && p.currency !== 'RWF') throw bad('Paying by phone works with RWF.');
    if (p.on && (!p.price || (!p.how && !p.phone))) throw bad('Enter a price and how people pay you.');
    await PRO(); await setSetting('pro', p); await audit(ctx, p.on ? 'Pro is open' : 'Pro is closed', p.price + ' ' + p.currency); return p;
  },
  async tryPro(ctx) {
    const p = await PRO(); if (!p.on || !p.trial) throw bad('There is no free trial now.');
    const r = await one(`update users set pro_trial = $2 where id = $1 and pro_trial = 0 and pro_until = 0 and role <> 'founder' returning id`, [ctx.uid, Date.now()]); if (!r) throw forbidden('You already had Pro on this account.');
    await addPro(ctx.uid, p.trial, 'A free trial of ' + (p.trial === 1 ? '1 day' : p.trial + ' days')); return { ok: true };
  },
  async askPro(ctx, a) {
    const p = await PRO(), m = [1, 3, 12].includes(a.months) ? a.months : 1; if (!p.on) throw bad('Pro is not open yet.');
    let to = null; if (a.username) { to = await one(`select u.id, u.role from users u where u.username = $2 and not u.banned and ${NOBLOCK('u', '$1')}`, [ctx.uid, clean(a.username, 40, true).toLowerCase().replace(/^@/, '')]); if (!to) throw notFound('This account does not exist.'); if (to.role === 'founder') throw bad('The owner already has Pro.'); if (to.id === ctx.uid) to = null; }
    await limit('pro:' + ctx.uid, 6, 3600000); await q(`delete from pro_requests where user_id = $1 and status = 'waiting'`, [ctx.uid]);
    await q('insert into pro_requests (id, user_id, months, amount, currency, note, at, for_id) values ($1,$2,$3,$4,$5,$6,$7,$8)', [rid(), ctx.uid, m, proPrice(p, m), p.currency, clean(a.note, 120, true), Date.now(), to?.id || null]);
    emit((await q(`select id from users where role = 'founder'`)).map((u) => u.id), { t: 'newuser' }); return { ok: true };
  },
  async stopAskPro(ctx) { await q(`delete from pro_requests where user_id = $1 and status = 'waiting'`, [ctx.uid]); return { ok: true }; },
  async proQueue(ctx) { boss(ctx); return { items: await q(`select r.id, r.months, r.amount::float amount, r.currency, r.note, r.status, r.at, u.num, f.username "for", ${CARD('u')} "user" from pro_requests r join users u on u.id = r.user_id left join users f on f.id = r.for_id order by (r.status = 'waiting') desc, r.at desc limit 100`) }; },
  async settlePro(ctx, a) {
    boss(ctx); const r = await one(`update pro_requests set status = $2, done_at = $3 where id = $1 and status = 'waiting' returning *`, [String(a.id), a.ok ? 'paid' : 'declined', Date.now()]); if (!r) throw notFound();
    const by = r.for_id && (await one('select name from users where id = $1', [r.user_id]));
    if (a.ok) { await addPro(r.for_id || r.user_id, r.months * 30, months(r.months) + (by ? ', a gift from ' + by.name : '')); if (by) emit(r.user_id, { t: 'me' }); }
    else { await notify(r.user_id, null, 'pro', { text: 'declined', link: '#/pro', key: 'prono:' + r.id }); emit(r.user_id, { t: 'me' }); }
    await audit(ctx, a.ok ? 'Confirmed a Pro payment' : 'Declined a Pro request', r.amount + ' ' + r.currency); return { ok: true };
  },
  // ---------- songs from the internet: the free 30 second previews of the iTunes catalogue ----------
  async songs(ctx, a) {
    await limit('songs:' + ctx.uid, 60, 60000); const term = clean(a.q, 80, true); if (!term) return { items: [] };
    let j; try { const r = await fetch(MUSIC + '/search?media=music&entity=song&limit=25&term=' + encodeURIComponent(term), { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error(r.status); j = await r.json(); } catch { throw bad('Songs cannot be loaded now. Check the internet connection of the server, or use a song from your device.'); }
    return { items: (j.results || []).filter((x) => x.previewUrl).map((x) => ({ title: x.trackName, artist: x.artistName, art: x.artworkUrl100, url: x.previewUrl, link: x.trackViewUrl })) };
  },
  // ---------- statistics of your own account ----------
  async viewed(ctx, { ids }) {
    const list = [...new Set(Array.isArray(ids) ? ids.map(String) : [])].slice(0, 30);
    if (!list.length) return { ok: true };
    await q(`with n as (insert into post_views select p.id, $1, $3 from posts p join users u on u.id = p.user_id where p.id = any($2::text[]) and p.user_id <> $1 and ${VIS('u', '$1')} on conflict do nothing returning post_id) update posts set views = views + 1 where id in (select post_id from n)`, [ctx.uid, list, Date.now()]);
    return { ok: true };
  },
  async myStats(ctx) {
    const from = today() - 29, t = from * DAY, per = async (sql) => { const a = Array(30).fill(0); for (const r of await q(sql, [ctx.uid, t])) { const i = r.d - from; if (i >= 0 && i < 30) a[i] = r.n; } return a; };
    const total = await one(`select u.followers, u.following, (select count(*)::int from posts where user_id = u.id) posts, (select coalesce(sum(views),0)::int from posts where user_id = u.id) views, (select coalesce(sum(like_count),0)::int from posts where user_id = u.id) likes,
      (select coalesce(sum(comment_count),0)::int from posts where user_id = u.id) comments, (select coalesce(sum(shares),0)::int from posts where user_id = u.id) shares, (select count(*)::int from story_views v join stories s on s.id = v.story_id where s.user_id = u.id) "storyViews", (select count(*)::int from messages where from_id = u.id and kind not in ('system','call')) messages from users u where id = $1`, [ctx.uid]);
    return { total, from: t, series: {
      followers: await per(`select (at / 86400000)::int d, count(*)::int n from follows where b = $1 and status = 'ok' and at >= $2 group by 1`),
      views: await per(`select (v.at / 86400000)::int d, count(*)::int n from post_views v join posts p on p.id = v.post_id where p.user_id = $1 and v.at >= $2 group by 1`),
      visits: await per(`select day d, count(*)::int n from visits where owner = $1 and day >= $2::bigint / 86400000 group by 1`),
      messages: await per(`select (at / 86400000)::int d, count(*)::int n from messages where from_id = $1 and at >= $2 and kind not in ('system','call') group by 1`) },
      best: (await q(`select p.id, p.caption, p.media->0 media, p.views, p.like_count likes, p.comment_count comments, p.shares from posts p where user_id = $1 order by p.like_count + 2 * p.comment_count + 3 * p.shares + p.views / 10.0 desc, p.at desc limit 5`, [ctx.uid])) };
  },
  async trending(ctx) {
    const tags = await q(`select t tag, count(*)::int count from (select tags, user_id from posts where tags <> '{}' and audience = 'all' and at > $2 order by at desc limit 5000) p join users u on u.id = p.user_id, unnest(p.tags) t where not u.private and not u.banned and ${NOBLOCK('u', '$1')} group by t order by 2 desc, 1 limit 6`, [ctx.uid, Date.now() - 14 * DAY]);
    return { tags };
  },
  // ---------- business ----------
  async setBusiness(ctx, a) {
    const on = !!a.on, b = { category: clean(a.category, 40, true), phone: clean(a.phone, 30, true).replace(/[^\d+() -]/g, ''), email: clean(a.email, 100, true), address: clean(a.address, 120, true), shop: url(a.shop, 'shop link') };
    if (on && !b.category) throw bad('Choose what kind of business this is.');
    await q('update users set kind = $2, biz = $3 where id = $1', [ctx.uid, on ? 'business' : 'person', JSON.stringify(on ? b : ctx.user.biz)]);
    if (!on) await q(`update ads set status = 'ended' where owner = $1 and status in ('pending','active')`, [ctx.uid]);
    return { ok: true };
  },
  async saveProduct(ctx, a) {
    biz(ctx); await limit('prod:' + ctx.uid, 60, 3600000);
    const p = { title: clean(a.title, 80, true), about: clean(a.about, 600), price: clean(a.price, 30, true), link: url(a.link, 'link') };
    if (!p.title) throw bad('Give the product a name.');
    if (a.id) {
      const old = await one('select * from products where id = $1 and owner = $2', [String(a.id), ctx.uid]); if (!old) throw forbidden();
      const media = a.media?.length ? await picture(ctx.uid, a.media, 6, 'acct', ['image', 'video']) : old.media;
      await q('update products set title = $2, about = $3, price = $4, link = $5, media = $6 where id = $1', [old.id, p.title, p.about, p.price, p.link, JSON.stringify(media)]);
      return { id: old.id };
    }
    const id = rid(), media = await picture(ctx.uid, a.media, 6, 'acct', ['image', 'video']);
    await q('insert into products (id, owner, title, about, price, link, media, at) values ($1,$2,$3,$4,$5,$6,$7,$8)', [id, ctx.uid, p.title, p.about, p.price, p.link, JSON.stringify(media), Date.now()]);
    return { id };
  },
  async deleteProduct(ctx, { id }) { const r = await one('delete from products where id = $1 and (owner = $2 or $3) returning owner', [String(id), ctx.uid, ctx.user.role !== 'user']); if (!r) throw forbidden(); if (r.owner !== ctx.uid) await audit(ctx, 'Removed a product', String(id)); return { ok: true }; },
  async product(ctx, { id }) { const r = await one(`select ${PROD} from products p join users u on u.id = p.owner where p.id = $2 and ${VIS('u', '$1')}`, [ctx.uid, String(id)]); if (!r) throw notFound('This product is no longer available.'); return r.v; },
  async products(ctx, a) {
    const off = Math.max(0, a.offset | 0), words = clean(a.q, 60, true).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w + ':*').join(' & ');
    const r = await q(`select ${PROD} from products p join users u on u.id = p.owner where ${VIS('u', '$1')} and u.kind = 'business' and ($2::text is null or p.owner = $2) and ($3 = '' or to_tsvector('simple', p.title || ' ' || p.about) @@ to_tsquery('simple', nullif($3, ''))) order by p.at desc limit 25 offset $4`, [ctx.uid, a.owner || null, words, off]);
    return { items: r.slice(0, 24).map((x) => x.v), next: r.length > 24 ? off + 24 : null };
  },
  // Promotions are free and checked by a person. No payments exist, so none are pretended.
  async requestAd(ctx, a) {
    biz(ctx);
    if (!(await one('select 1 from products where id = $1 and owner = $2', [String(a.product), ctx.uid]))) throw forbidden();
    if ((await one(`select count(*)::int n from ads where owner = $1 and status in ('pending','active')`, [ctx.uid])).n >= 3) throw bad('You can have up to 3 promotions at a time.');
    await q('insert into ads (id, owner, product, days, at) values ($1,$2,$3,$4,$5)', [rid(), ctx.uid, a.product, Math.min(30, Math.max(1, a.days | 0 || 7)), Date.now()]);
    return { ok: true };
  },
  async myAds(ctx) { return { items: await q(`select a.id, a.status, a.days, a.at, a.ends, a.note, p.title, p.media->0 media, (select count(*)::int from ad_events where ad_id = a.id and kind = 'view') views, (select count(*)::int from ad_events where ad_id = a.id and kind = 'click') clicks from ads a join products p on p.id = a.product where a.owner = $1 order by a.at desc limit 50`, [ctx.uid]) }; },
  async endAd(ctx, { id }) { await q(`update ads set status = 'ended' where id = $1 and owner = $2`, [String(id), ctx.uid]); return { ok: true }; },
  async adQueue(ctx) { if (ctx.user.role === 'user') throw forbidden(); return { items: await q(`select a.id, a.status, a.days, a.at, a.ends, p.title, p.about, p.price, p.link, p.media->0 media, ${CARD('u')} "owner" from ads a join products p on p.id = a.product join users u on u.id = a.owner where a.status in ('pending','active') order by (a.status = 'pending') desc, a.at limit 100`) }; },
  async reviewAd(ctx, a) {
    if (ctx.user.role === 'user') throw forbidden();
    const r = await one(`update ads set status = $2, note = $3, ends = $4 + days * 86400000::bigint where id = $1 and status in ('pending','active') returning owner`, [String(a.id), a.ok ? 'active' : 'rejected', clean(a.note, 200, true), Date.now()]);
    if (!r) throw notFound(); await notify(r.owner, ctx.uid, 'ad', { text: a.ok ? 'approved' : 'not approved', link: '#/business' }); await audit(ctx, a.ok ? 'Approved a promotion' : 'Rejected a promotion', String(a.id));
    return { ok: true };
  },
  async ad(ctx) { // one promotion for the feed, not your own, least shown to you first
    if ((await setting('adson'))?.on === false) return null;
    const r = await one(`select a.id ad, ${PROD} from ads a join products p on p.id = a.product join users u on u.id = p.owner where a.status = 'active' and a.ends > $2 and u.id <> $1 and not u.banned and ${NOBLOCK('u', '$1')} order by (select count(*) from ad_events e where e.ad_id = a.id and e.user_id = $1), random() limit 1`, [ctx.uid, Date.now()]);
    return r ? { ad: r.ad, ...r.v } : null;
  },
  async adEvent(ctx, a) { if (['view', 'click'].includes(a.kind)) await q(`insert into ad_events select id, $2, $3, $4 from ads where id = $1 and status = 'active' and owner <> $2 on conflict do nothing`, [String(a.id), ctx.uid, a.kind, today()]); return { ok: true }; },
  // ---------- announcements ----------
  async announcements(ctx) { return { items: await q('select id, title, body, at from announcements where until > $1 and at > $2 order by at desc limit 5', [Date.now(), ctx.user.prefs.annSeen || 0]) }; },
  async seenAnnouncements(ctx) { await q('update users set prefs = prefs || $2 where id = $1', [ctx.uid, JSON.stringify({ annSeen: Date.now() })]); return { ok: true }; },
  async announce(ctx, a) {
    boss(ctx); const title = clean(a.title, 80, true), body = clean(a.body, 1000); if (!title || !body) throw bad('Write a title and a message.');
    await q('insert into announcements values ($1,$2,$3,$4,$5,$6)', [rid(), title, body, Date.now(), Date.now() + Math.min(60, Math.max(1, a.days | 0 || 7)) * DAY, ctx.uid]);
    await audit(ctx, 'Published an announcement', title);
    emit((await q('select id from users where online_until > $1', [Date.now()])).map((u) => u.id), { t: 'announce' });
    return { ok: true };
  },
  // ---------- searching for more than people ----------
  async searchAll(ctx, a) {
    await limit('search:' + ctx.uid, 120, 60000);
    const words = clean(a.q, 60, true).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 5).map((w) => w + ':*').join(' & ');
    if (!words) return { items: [] };
    if (a.kind === 'groups') return { items: await q(`select c.id, c.title, c.about, c.photo, (select count(*)::int from members where conv_id = c.id) n, exists (select 1 from members where conv_id = c.id and user_id = $1) joined from convs c where c.public and to_tsvector('simple', c.title) @@ to_tsquery('simple', $2) order by n desc limit 20`, [ctx.uid, words]) };
    if (a.kind === 'stories') return { items: (await q(`select ${CARD('u')} c, count(*)::int n from stories s join users u on u.id = s.user_id where s.expires > $3 and ${VIS('u', '$1')} and (to_tsvector('simple', s.text) @@ to_tsquery('simple', $2) or to_tsvector('simple', u.username || ' ' || u.name) @@ to_tsquery('simple', $2)) group by u.id limit 20`, [ctx.uid, words, Date.now()])).map((x) => ({ ...x.c, n: x.n })) };
    throw bad('Unknown search.');
  },
};
export { likeEsc };
