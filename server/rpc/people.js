import { q, one } from '../db.js';
import { bad, notFound, forbidden, clean, likeEsc, limit } from '../util.js';
import { CARD, REL, NOBLOCK, VIS, RING, notify, unnotify, tick, isPro } from './shared.js';

const LIST = `${CARD('u')} || jsonb_build_object('relation', ${REL('u', '$1')}, 'followers', u.followers)`;
const recount = async (a, b) => {
  await q(`update users set following = (select count(*) from follows where a = $1 and status = 'ok') where id = $1`, [a]);
  return (await one(`update users set followers = (select count(*) from follows where b = $1 and status = 'ok') where id = $1 returning followers`, [b]))?.followers || 0;
};
import { badgesOf, progress } from './more.js';
export async function profile(me, username) {
  const r = await one(`select u.*, ${REL('u', '$1')} relation, ${VIS('u', '$1')} visible, ${RING('u', '$1')} ring,
      (select count(*)::int from posts where user_id = u.id) posts,
      exists (select 1 from follows where a = u.id and b = $1 and status = 'ok') followed_by,
      exists (select 1 from blocks where a = $1 and b = u.id) blocked
    from users u where u.username = $2 and (u.id = $1 or not u.banned) and not exists (select 1 from blocks where a = u.id and b = $1)`, [me, username]);
  if (!r) throw notFound('This account does not exist.');
  const mutual = r.relation === 'self' ? [] : await q(`select ${CARD('u')} c, count(*) over ()::int n from follows f join follows g on g.a = $1 and g.b = f.a and g.status = 'ok' join users u on u.id = f.a
    where f.b = $2 and f.status = 'ok' order by u.followers desc limit 3`, [me, r.id]);
  if (r.relation !== 'self') await q('insert into visits values ($1,$2,$3) on conflict do nothing', [r.id, me, Math.floor(Date.now() / 86400000)]);
  return {
    cover: r.cover, kind: r.kind, biz: r.kind === 'business' ? r.biz : null, badges: await badgesOf(r.id),
    id: r.id, username: r.username, name: r.name, avatar: r.avatar, verified: tick(r), pro: isPro(r), founder: r.role === 'founder' || undefined, deco: r.deco, num: r.relation === 'self' || r.followed_by ? r.num : undefined, private: r.private, bio: r.bio, website: r.website, links: isPro(r) && r.visible ? r.links : [],
    posts: r.posts, followers: r.followers, following: r.following, relation: r.relation, followedBy: r.followed_by, blocked: r.blocked,
    visible: r.visible, admin: r.role !== 'user', joined: r.created_at, ring: r.visible ? r.ring : 0,
    mutual: mutual.map((m) => m.c), mutualCount: mutual[0]?.n || 0,
  };
}
async function follows(ctx, { userId, offset, q: term }, side) {
  if (!(await one(`select 1 from users u where u.id = $2 and ${VIS('u', '$1')}`, [ctx.uid, userId]))) throw forbidden('This account is private.');
  const off = Math.max(0, offset | 0), t = '%' + likeEsc(clean(term, 50, true).toLowerCase()) + '%';
  const [here, other] = side === 'followers' ? ['b', 'a'] : ['a', 'b'];
  const r = await q(`select ${LIST} c from follows f join users u on u.id = f.${other} where f.${here} = $2 and f.status = 'ok' and not u.banned and ${NOBLOCK('u', '$1')}
    and (u.username || ' ' || lower(u.name)) like $3 order by f.at desc limit 31 offset $4`, [ctx.uid, userId, t, off]);
  return { items: r.slice(0, 30).map((x) => x.c), next: r.length > 30 ? off + 30 : null };
}
export const methods = {
  user: (ctx, { username }) => profile(ctx.uid, String(username || '').toLowerCase()),
  async search(ctx, a) {
    await limit('search:' + ctx.uid, 120, 60000);
    const raw = clean(a.q, 60, true).toLowerCase(), term = raw.replace(/^[@#]/, ''), off = Math.min(500, Math.max(0, a.offset | 0));
    if (!term) return { users: [], tags: [], next: null };
    let users = [], next = null;
    if (!raw.startsWith('#')) {
      const e = likeEsc(term), only = a.filter === 'verified' ? 'and (u.verified or u.gold)' : a.filter === 'following' ? `and exists (select 1 from follows where a = $1 and b = u.id and status = 'ok')` : '';
      // Each step uses an index and stops early, so this stays fast with millions of accounts: the most followed
      // accounts first, then usernames that start with the text, then any word in the name that does.
      const words = term.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 5).map((w) => w + ':*').join(' & ');
      const find = (cand, extra = []) => q(`with cand as (${cand}) select ${LIST} || jsonb_build_object('bio', case when u.private then '' else left(u.bio, 80) end) c from users u
        where u.id in (select id from cand) and u.id <> $1 and not u.banned and ${NOBLOCK('u', '$1')} ${only} and (coalesce((u.prefs->>'discoverable')::boolean, true) or u.username = $2)
        order by (u.username = $2) desc, (u.username like $3) desc, (lower(u.name) like $3) desc, u.followers desc, u.username limit 21 offset $4`, [ctx.uid, term, e + '%', off, ...extra]);
      const TOP = `select id from users where username = $2 union all select id from (select id, username, name from users order by followers desc, id limit 5000) p where username like $3 or lower(name) like $3 or lower(name) like '% ' || $3`;
      const mine = a.filter === 'following' ? `union all select u.id from follows f join users u on u.id = f.b where f.a = $1 and f.status = 'ok' and (u.username like $3 or lower(u.name) like '%' || $3)` : '';
      let r = words ? await find(`${TOP} ${mine} union all (select id from users where username like $3 limit 600) union all (select id from users where to_tsvector('simple', username || ' ' || name) @@ to_tsquery('simple', $5) limit 600)`, [words]) : await find(`${TOP} union all (select id from users where username like $3 limit 600)`);
      if (!r.length && !off && term.length > 2) r = await find(`select id from users where (username || ' ' || lower(name)) like '%' || $3 limit 200`); // the middle of a word
      users = r.slice(0, 20).map((x) => x.c); next = r.length > 20 ? off + 20 : null;
    }
    const tags = off ? [] : await q(`select t tag, count(*)::int count from (select tags, user_id from posts where tags <> '{}' order by at desc limit 5000) p join users u on u.id = p.user_id, unnest(p.tags) t where t like $2 and ${VIS('u', '$1')} group by t order by 2 desc limit 8`, [ctx.uid, likeEsc(term) + '%']);
    return { users, tags, next };
  },
  // Every account has a Cench number. Anyone who knows it can call or message, wherever the person is.
  async dial(ctx, { num }) {
    await limit('dial:' + ctx.uid, 40, 60000);
    const r = await one(`select ${LIST} c from users u where u.num = $2 and not u.banned and ${NOBLOCK('u', '$1')}`, [ctx.uid, String(num || '').replace(/\D/g, '')]);
    if (!r) throw notFound('Nobody has that Cench number.');
    return r.c;
  },
  async recent(ctx) {
    const r = await q(`select s.q, case when u.id is not null then ${LIST} end c from recent_searches s left join users u on u.id = s.target and not u.banned and ${NOBLOCK('u', '$1')} where s.user_id = $1 order by s.at desc limit 12`, [ctx.uid]);
    return { items: r.map((x) => ({ q: x.q, user: x.c })) };
  },
  async addRecent(ctx, a) {
    const t = clean(a.q, 60, true).toLowerCase();
    if (!t) return { ok: true };
    await q('insert into recent_searches values ($1,$2,(select id from users where id = $3),$4) on conflict (user_id, q) do update set at = excluded.at, target = excluded.target', [ctx.uid, t, a.userId || null, Date.now()]);
    await q('delete from recent_searches where user_id = $1 and q not in (select q from recent_searches where user_id = $1 order by at desc limit 30)', [ctx.uid]);
    return { ok: true };
  },
  async clearRecent(ctx, a) { await q('delete from recent_searches where user_id = $1 and ($2::text is null or q = $2)', [ctx.uid, a.q || null]); return { ok: true }; },
  async suggestions(ctx) {
    const r = await q(`with mine as (select b from follows where a = $1 and status = 'ok'),
      near as (select f.b id, count(*)::int n, min(f.a) via from follows f join mine on mine.b = f.a where f.status = 'ok' group by f.b),
      pop as (select id from users where not banned order by followers desc limit 60),
      fresh as (select id from users where not banned order by created_at desc limit 40), fea as (select id from users where boost_until > $2 and not banned order by boost_until desc limit 20),
      cand as (select id from near union select id from pop union select id from fresh union select id from fea)
      select ${LIST} || jsonb_build_object('featured', u.boost_until > $2) c, coalesce(near.n, 0) n, v.username via from cand join users u on u.id = cand.id left join near on near.id = u.id left join users v on v.id = near.via
      where u.id <> $1 and not u.banned and coalesce((u.prefs->>'discoverable')::boolean, true) and not exists (select 1 from follows where a = $1 and b = u.id) and ${NOBLOCK('u', '$1')}
      order by u.gold desc, u.boost_until > $2 desc, coalesce(near.n, 0) desc, u.followers desc, u.created_at desc limit 10`, [ctx.uid, Date.now()]);
    return { items: r.map((x) => ({ ...x.c, mutual: x.n ? 'Followed by ' + x.via + (x.n > 1 ? ` + ${x.n - 1} more` : '') : '' })) };
  },
  async follow(ctx, { userId }) {
    await limit('follow:' + ctx.uid, 200, 3600000);
    const t = await one(`select u.id, u.private from users u where u.id = $2 and u.id <> $1 and not u.banned and ${NOBLOCK('u', '$1')}`, [ctx.uid, userId]);
    if (!t) throw notFound('This account does not exist.');
    const status = t.private ? 'pending' : 'ok';
    const r = await one('insert into follows values ($1,$2,$3,$4) on conflict do nothing returning status', [ctx.uid, userId, status, Date.now()]);
    if (r) await notify(userId, ctx.uid, status === 'ok' ? 'follow' : 'request', { key: (status === 'ok' ? 'f:' : 'r:') + ctx.uid + ':' + userId });
    const cur = r || (await one('select status from follows where a = $1 and b = $2', [ctx.uid, userId]));
    const followers = await recount(ctx.uid, userId);
    if (r && followers >= 100) await progress(userId); // may switch on the blue tick
    return { relation: cur.status === 'ok' ? 'following' : 'requested', followers };
  },
  async unfollow(ctx, { userId }) {
    await q('delete from follows where a = $1 and b = $2', [ctx.uid, userId]);
    await unnotify('f:' + ctx.uid + ':' + userId); await unnotify('r:' + ctx.uid + ':' + userId);
    return { relation: 'none', followers: await recount(ctx.uid, userId) };
  },
  async acceptFollow(ctx, { userId }) {
    if (!(await one(`update follows set status = 'ok' where a = $1 and b = $2 and status = 'pending' returning a`, [userId, ctx.uid]))) throw notFound('That request is gone.');
    await recount(userId, ctx.uid);
    await unnotify('r:' + userId + ':' + ctx.uid);
    await notify(userId, ctx.uid, 'accept', { key: 'a:' + ctx.uid + ':' + userId });
    return { ok: true };
  },
  async declineFollow(ctx, { userId }) {
    await q(`delete from follows where a = $1 and b = $2 and status = 'pending'`, [userId, ctx.uid]);
    await unnotify('r:' + userId + ':' + ctx.uid);
    return { ok: true };
  },
  async removeFollower(ctx, { userId }) {
    await q('delete from follows where a = $1 and b = $2', [userId, ctx.uid]);
    await recount(userId, ctx.uid);
    await unnotify('f:' + userId + ':' + ctx.uid);
    return { ok: true };
  },
  followers: (ctx, a) => follows(ctx, a, 'followers'),
  following: (ctx, a) => follows(ctx, a, 'following'),
  async block(ctx, { userId }) {
    if (userId === ctx.uid || !(await one('select 1 from users where id = $1', [userId]))) throw bad('You cannot block this account.');
    await q('insert into blocks values ($1,$2,$3) on conflict do nothing', [ctx.uid, userId, Date.now()]);
    await q('delete from follows where (a = $1 and b = $2) or (a = $2 and b = $1)', [ctx.uid, userId]);
    await recount(ctx.uid, userId); await recount(userId, ctx.uid);
    return { ok: true };
  },
  async unblock(ctx, { userId }) { await q('delete from blocks where a = $1 and b = $2', [ctx.uid, userId]); return { ok: true }; },
  async blocked(ctx) { return { items: (await q(`select ${CARD('u')} c from blocks b join users u on u.id = b.b where b.a = $1 order by b.at desc`, [ctx.uid])).map((x) => x.c) }; },
};
