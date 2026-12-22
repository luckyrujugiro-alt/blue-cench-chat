import { q, one, tx } from '../db.js';
import { bad, notFound, forbidden, rid, clean, tagsOf, mentionsOf, limit } from '../util.js';
import { CARD, REL, NOBLOCK, VIS, RING, notify, unnotify, claimMedia, canSee, audit, song, style } from './shared.js';

const FILTERS = ['none', 'aqua', 'dusk', 'noir', 'vivid', 'fade', 'warm', 'cool', 'sepia', 'pop'];
const PV = `jsonb_build_object('id', p.id, 'user', ${CARD('u')} || jsonb_build_object('ring', ${RING('u', '$1')}), 'caption', p.caption, 'media', p.media, 'location', p.location, 'song', p.song, 'style', p.style,
  'at', p.at, 'edited', p.edited, 'likes', p.like_count, 'comments', p.comment_count, 'views', case when p.user_id = $1 then p.views end, 'shares', p.shares, 'audience', p.audience, 'commentsOff', p.comments_off,
  'liked', exists (select 1 from post_likes where post_id = p.id and user_id = $1), 'saved', exists (select 1 from saves where post_id = p.id and user_id = $1)) v`;
const SEEN = `(p.audience = 'all' or p.user_id = $1 or exists (select 1 from follows where a = $1 and b = p.user_id and status = 'ok'))`;
const FROM = 'from posts p join users u on u.id = p.user_id';
export const picture = async (uid, arr, max, scope, kinds) => (await claimMedia(uid, arr, max, scope, kinds)).map(({ row, src, ...m }) => ({ ...m, alt: clean(src.alt, 300, true), filter: FILTERS.includes(src.filter) ? src.filter : 'none' }));
export async function getPost(ctx, id) {
  const r = await one(`select ${PV}, ${VIS('u', '$1')} and ${SEEN} ok ${FROM} where p.id = $2`, [ctx.uid, String(id)]);
  if (!r) throw notFound('This post is no longer available.');
  if (!r.ok) throw forbidden('Only followers can see this post.');
  return r.v;
}
const page = (r, n) => ({ items: r.slice(0, n).map((x) => x.v), next: r.length > n ? r[n - 1].v.at : null });
const pageOff = (r, n, off) => ({ items: r.slice(0, n).map((x) => x.v), next: r.length > n ? off + n : null });
async function mention(ctx, text, postId, commentId, told) {
  const names = mentionsOf(text);
  if (!names.length) return;
  for (const u of await q('select id from users where username = any($1::text[]) and not banned', [names])) {
    if (told.has(u.id) || !(await canSee(u.id, commentId ? (await one('select user_id from posts where id = $1', [postId])).user_id : ctx.uid))) continue;
    told.add(u.id);
    await notify(u.id, ctx.uid, 'mention', { postId, commentId, text: commentId ? text.slice(0, 80) : '', key: 'm:' + (commentId || postId) + ':' + u.id });
  }
}
const CV = `jsonb_build_object('id', c.id, 'postId', c.post_id, 'user', ${CARD('u')}, 'text', c.text, 'at', c.at, 'parent', c.parent, 'likes', c.like_count,
  'liked', exists (select 1 from comment_likes where comment_id = c.id and user_id = $1), 'replies', (select count(*)::int from comments k where k.parent = c.id),
  'canDelete', c.user_id = $1 or exists (select 1 from posts where id = c.post_id and user_id = $1)) v`;
const flip = async (table, col, target, id, uid, on) => tx(async (t) => {
  const r = on ? await t.one(`insert into ${table} values ($1,$2,$3) on conflict do nothing returning 1 x`, [id, uid, Date.now()]) : await t.one(`delete from ${table} where ${col} = $1 and user_id = $2 returning 1 x`, [id, uid]);
  if (r) await t.q(`update ${target} set like_count = greatest(0, like_count + $2) where id = $1`, [id, on ? 1 : -1]);
  return { changed: !!r, likes: (await t.one(`select like_count n from ${target} where id = $1`, [id]))?.n || 0 };
});
export async function deleteComment(id) {
  await tx(async (t) => {
    const c = await t.one('delete from comments where id = $1 returning post_id', [id]);
    if (c) await t.q('update posts set comment_count = (select count(*) from comments where post_id = $1) where id = $1', [c.post_id]);
  });
}
export const methods = {
  async createPost(ctx, a) {
    await limit('post:' + ctx.uid, 30, 3600000);
    const caption = clean(a.caption, 2200), id = rid();
    if (!a.media?.length && !caption) throw bad('Write something, or add a photo or video.');
    const media = a.media?.length ? await picture(ctx.uid, a.media, 10, 'acct', ['image', 'video']) : [];
    await q('insert into posts (id, user_id, caption, media, tags, location, at, comments_off, audience, song, style) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [id, ctx.uid, caption, JSON.stringify(media), tagsOf(caption), clean(a.location, 80, true), Date.now(), !!a.commentsOff, a.audience === 'followers' ? 'followers' : 'all', a.song ? JSON.stringify(await song(ctx.uid, a.song)) : null, JSON.stringify(media.length ? {} : style(a.style))]);
    await mention(ctx, caption, id, null, new Set([ctx.uid]));
    return getPost(ctx, id);
  },
  async editPost(ctx, a) {
    const p = await one('select * from posts where id = $1 and user_id = $2', [String(a.id), ctx.uid]);
    if (!p) throw forbidden();
    const caption = 'caption' in a ? clean(a.caption, 2200) : p.caption;
    await q('update posts set caption = $2, tags = $3, location = $4, comments_off = $5, edited = $6, audience = $7 where id = $1',
      [p.id, caption, tagsOf(caption), 'location' in a ? clean(a.location, 80, true) : p.location, 'commentsOff' in a ? !!a.commentsOff : p.comments_off, caption !== p.caption ? Date.now() : p.edited, 'audience' in a ? (a.audience === 'followers' ? 'followers' : 'all') : p.audience]);
    return getPost(ctx, p.id);
  },
  async deletePost(ctx, { id }) {
    const p = await one('select user_id, media from posts where id = $1', [String(id)]);
    if (!p || (p.user_id !== ctx.uid && ctx.user.role === 'user')) throw forbidden();
    if (p.user_id !== ctx.uid) await audit(ctx, 'Removed a post', String(id));
    await dropPost(id, p);
    return { ok: true };
  },
  post: (ctx, { id }) => getPost(ctx, id),
  async feed(ctx, { before }) {
    return page(await q(`select ${PV} ${FROM} where (p.user_id = $1 or p.user_id in (select b from follows where a = $1 and status = 'ok')) and not u.banned and ${NOBLOCK('u', '$1')} and p.at < $2 order by p.at desc limit 9`, [ctx.uid, before || 9e15]), 8);
  },
  async explore(ctx, { offset, q: term }) {
    const off = Math.min(2000, Math.max(0, offset | 0)), words = clean(term, 60, true).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 5).map((w) => w + ':*').join(' & ');
    return pageOff(await q(`with recent as (select * from posts where ($4 = '' or to_tsvector('simple', caption) @@ to_tsquery('simple', nullif($4, ''))) order by at desc limit 3000)
      select ${PV} from recent p join users u on u.id = p.user_id where u.id <> $1 and not u.private and not u.banned and p.audience = 'all' and ${NOBLOCK('u', '$1')} and ($4 = '' or to_tsvector('simple', p.caption) @@ to_tsquery('simple', nullif($4, '')))
      order by (p.like_count + 2 * p.comment_count + 1) / power(($2 - p.at) / 3600000.0 + 2, 0.7) desc, p.at desc limit 25 offset $3`, [ctx.uid, Date.now(), off, words]), 24, off);
  },
  async userPosts(ctx, { userId, before }) {
    if (!(await canSee(ctx.uid, userId))) return { items: [], next: null, locked: true };
    return page(await q(`select ${PV} ${FROM} where p.user_id = $2 and p.at < $3 and ${SEEN} order by p.at desc limit 13`, [ctx.uid, userId, before || 9e15]), 12);
  },
  async tag(ctx, a) {
    const tag = String(a.tag || '').toLowerCase().replace(/^#/, ''), off = Math.max(0, a.offset | 0);
    const r = await q(`select ${PV}, count(*) over ()::int n ${FROM} where p.tags @> array[$2]::text[] and ${VIS('u', '$1')} and ${SEEN} order by p.at desc limit 25 offset $3`, [ctx.uid, tag, off]);
    return { tag, count: r[0]?.n || 0, ...pageOff(r, 24, off) };
  },
  async like(ctx, { id }) {
    const p = await getPost(ctx, id), r = await flip('post_likes', 'post_id', 'posts', id, ctx.uid, true);
    if (r.changed) await notify(p.user.id, ctx.uid, 'like', { postId: id, key: 'l:' + id + ':' + ctx.uid });
    return { likes: r.likes };
  },
  async unlike(ctx, { id }) {
    const r = await flip('post_likes', 'post_id', 'posts', String(id), ctx.uid, false);
    await unnotify('l:' + id + ':' + ctx.uid);
    return { likes: r.likes };
  },
  async likers(ctx, { id }) {
    await getPost(ctx, id);
    return { items: (await q(`select ${CARD('u')} || jsonb_build_object('relation', ${REL('u', '$1')}) v from post_likes l join users u on u.id = l.user_id where l.post_id = $2 and not u.banned and ${NOBLOCK('u', '$1')} order by l.at desc limit 100`, [ctx.uid, id])).map((x) => x.v) };
  },
  async save(ctx, { id }) { await getPost(ctx, id); await q('insert into saves values ($1,$2,$3) on conflict do nothing', [ctx.uid, id, Date.now()]); return { saved: true }; },
  async unsave(ctx, { id }) { await q('delete from saves where user_id = $1 and post_id = $2', [ctx.uid, String(id)]); return { saved: false }; },
  async saved(ctx, { offset }) {
    const off = Math.max(0, offset | 0);
    return pageOff(await q(`select ${PV} from saves s join posts p on p.id = s.post_id join users u on u.id = p.user_id where s.user_id = $1 and ${VIS('u', '$1')} and ${SEEN} order by s.at desc limit 25 offset $2`, [ctx.uid, off]), 24, off);
  },
  async comments(ctx, { postId, parent, after }) {
    await getPost(ctx, postId);
    const n = parent ? 50 : 15;
    return page(await q(`select ${CV} from comments c join users u on u.id = c.user_id where c.post_id = $2 and c.parent is not distinct from $3 and c.at > $4 and not u.banned and ${NOBLOCK('u', '$1')} order by c.at limit ${n + 1}`, [ctx.uid, postId, parent || null, after || 0]), n);
  },
  async addComment(ctx, a) {
    await limit('comment:' + ctx.uid, 60, 600000);
    const p = await getPost(ctx, a.postId), text = clean(a.text, 1000);
    if (p.commentsOff) throw forbidden('Comments are turned off for this post.');
    if (!text) throw bad('Write something first.');
    let par = a.parent ? await one('select * from comments where id = $1 and post_id = $2', [a.parent, p.id]) : null;
    if (a.parent && !par) throw notFound('That comment is gone.');
    const to = par?.user_id;
    if (par?.parent) par = { id: par.parent };
    const id = rid();
    await tx(async (t) => {
      await t.q('insert into comments (id, post_id, user_id, parent, text, at) values ($1,$2,$3,$4,$5,$6)', [id, p.id, ctx.uid, par?.id || null, text, Date.now()]);
      await t.q('update posts set comment_count = comment_count + 1 where id = $1', [p.id]);
    });
    const told = new Set([ctx.uid]), o = { postId: p.id, commentId: id, text: text.slice(0, 80) };
    if (to && !told.has(to)) { told.add(to); await notify(to, ctx.uid, 'reply', o); }
    if (!told.has(p.user.id)) { told.add(p.user.id); await notify(p.user.id, ctx.uid, 'comment', o); }
    await mention(ctx, text, p.id, id, told);
    return (await one(`select ${CV} from comments c join users u on u.id = c.user_id where c.id = $2`, [ctx.uid, id])).v;
  },
  async deleteComment(ctx, { id }) {
    const c = await one('select c.user_id, p.user_id owner from comments c join posts p on p.id = c.post_id where c.id = $1', [String(id)]);
    if (!c) return { ok: true };
    if (c.user_id !== ctx.uid && c.owner !== ctx.uid) { if (ctx.user.role === 'user') throw forbidden(); await audit(ctx, 'Removed a comment', String(id)); }
    await deleteComment(id);
    return { ok: true };
  },
  async likeComment(ctx, { id }) {
    const c = await one('select post_id from comments where id = $1', [String(id)]);
    if (!c) throw notFound('That comment is gone.');
    await getPost(ctx, c.post_id);
    return { likes: (await flip('comment_likes', 'comment_id', 'comments', id, ctx.uid, true)).likes };
  },
  async unlikeComment(ctx, { id }) { return { likes: (await flip('comment_likes', 'comment_id', 'comments', String(id), ctx.uid, false)).likes }; },
};
export async function dropPost(id, p) {
  await q('delete from posts where id = $1', [id]);
  await q('delete from media where id = any($1::text[])', [p.media.flatMap((m) => [m.id, m.poster]).filter(Boolean)]);
}
