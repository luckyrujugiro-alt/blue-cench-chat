import { q, one } from '../db.js';
import { bad, notFound, forbidden, rid, clean, DAY, limit } from '../util.js';
import { CARD, VIS, canSee, notify, style, song, isPro } from './shared.js';
import { picture } from './posts.js';

const BGS = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10', 'g11', 'g12', 'g13', 'g14', 'g15', 'g16'];
const SV = `jsonb_build_object('id', s.id, 'userId', s.user_id, 'media', s.media, 'text', s.text, 'bg', s.bg, 'style', s.style, 'at', s.at, 'expires', s.expires,
  'seen', s.user_id = $1 or exists (select 1 from story_views where story_id = s.id and user_id = $1),
  'react', (select emoji from story_reacts where story_id = s.id and user_id = $1), 'views', case when s.user_id = $1 then (select count(*)::int from story_views where story_id = s.id) end) v`;
const who = async (id) => (await one(`select ${CARD('u')} c from users u where id = $1`, [id])).c;
export const methods = {
  async storiesTray(ctx) {
    const r = await q(`select ${CARD('u')} c, count(*)::int count, max(s.at) at, u.id <> $1 and bool_or(not exists (select 1 from story_views where story_id = s.id and user_id = $1)) unseen
      from stories s join users u on u.id = s.user_id where s.expires > $2 and (u.id = $1 or u.id in (select b from follows where a = $1 and status = 'ok')) and ${VIS('u', '$1')}
      group by u.id order by (u.id = $1) desc, 4 desc, 3 desc limit 60`, [ctx.uid, Date.now()]);
    return { items: r.map((x) => ({ user: x.c, count: x.count, unseen: x.unseen, at: x.at })) };
  },
  async storiesOf(ctx, { userId }) {
    if (!(await canSee(ctx.uid, userId))) throw forbidden('This account is private.');
    return { user: await who(userId), items: (await q(`select ${SV} from stories s where s.user_id = $2 and s.expires > $3 order by s.at`, [ctx.uid, userId, Date.now()])).map((x) => x.v) };
  },
  async createStory(ctx, a) {
    await limit('story:' + ctx.uid, 60, 3600000);
    const text = clean(a.text, 200), t = Date.now(), id = rid();
    const media = a.media ? (await picture(ctx.uid, [a.media], 1, 'acct', ['image', 'video']))[0] : null;
    const st = style(a.style); if (a.song) st.song = await song(ctx.uid, a.song);
    if (!media && !text && !st.stickers) throw bad('Add a photo or some text.');
    const hours = [48, 72].includes(a.hours) ? a.hours : 24; if (hours > 24 && !isPro(ctx.user)) throw forbidden('Longer stories come with Cench Pro.');
    if (media?.dur > 60.5) throw bad('Story videos can be up to 60 seconds long.');
    await q('insert into stories (id, user_id, media, text, bg, at, expires, style) values ($1,$2,$3,$4,$5,$6,$7,$8)', [id, ctx.uid, media && JSON.stringify(media), text, media ? null : BGS.includes(a.bg) ? a.bg : 'g1', t, t + hours * 3600000, JSON.stringify(st)]);
    return (await one(`select ${SV} from stories s where id = $2`, [ctx.uid, id])).v;
  },
  async viewStory(ctx, { id }) {
    const s = await one('select user_id from stories where id = $1', [String(id)]);
    if (!s || s.user_id === ctx.uid) return { ok: true };
    if (!(await canSee(ctx.uid, s.user_id))) throw forbidden();
    await q('insert into story_views values ($1,$2,$3) on conflict do nothing', [id, ctx.uid, Date.now()]);
    return { ok: true };
  },
  async reactStory(ctx, { id, emoji }) {
    const s = await one('select user_id, expires from stories where id = $1', [String(id)]), e = clean(emoji, 12, true);
    if (!s || !(await canSee(ctx.uid, s.user_id))) throw notFound('That story is gone.');
    if (s.user_id === ctx.uid) throw bad('This is your own story.');
    if (!e) { await q('delete from story_reacts where story_id = $1 and user_id = $2', [id, ctx.uid]); return { ok: true }; }
    if (!/\p{Extended_Pictographic}/u.test(e)) throw bad('Choose an emoji.');
    await methods.viewStory(ctx, { id });
    await q('insert into story_reacts values ($1,$2,$3,$4) on conflict (story_id, user_id) do update set emoji = excluded.emoji', [id, ctx.uid, e, Date.now()]);
    await notify(s.user_id, ctx.uid, 'sreact', { text: e, key: 'sr:' + id + ':' + ctx.uid });
    return { ok: true };
  },
  async updateHighlight(ctx, a) {
    const g = await one('select * from highlights where id = $1 and user_id = $2', [String(a.id), ctx.uid]);
    if (!g) throw forbidden();
    let ids = g.story_ids;
    if (Array.isArray(a.storyIds)) { const own = new Set((await q('select id from stories where user_id = $1 and id = any($2::text[])', [ctx.uid, a.storyIds.map(String)])).map((x) => x.id)); ids = [...new Set(a.storyIds.map(String))].filter((x) => own.has(x)); if (!ids.length) throw bad('Keep at least one story, or delete the highlight.'); }
    await q('update highlights set title = $2, story_ids = $3 where id = $1', [g.id, 'title' in a ? clean(a.title, 24, true) || g.title : g.title, ids]);
    return { ok: true };
  },
  async storyViewers(ctx, { id }) {
    if (!(await one('select 1 from stories where id = $1 and user_id = $2', [String(id), ctx.uid]))) throw forbidden();
    return { items: (await q(`select ${CARD('u')} c, v.at, (select emoji from story_reacts where story_id = v.story_id and user_id = v.user_id) react from story_views v join users u on u.id = v.user_id where v.story_id = $1 order by v.at desc limit 500`, [id])).map((x) => ({ user: x.c, at: x.at, react: x.react })) };
  },
  async deleteStory(ctx, { id }) {
    const s = await one('delete from stories where id = $1 and user_id = $2 returning media', [String(id), ctx.uid]);
    if (!s) throw forbidden();
    await q('update highlights set story_ids = array_remove(story_ids, $2) where user_id = $1', [ctx.uid, id]);
    await q(`delete from highlights where user_id = $1 and story_ids = '{}'`, [ctx.uid]);
    if (s.media) await q('delete from media where id = any($1::text[])', [[s.media.id, s.media.poster].filter(Boolean)]);
    return { ok: true };
  },
  async archive(ctx, { before }) {
    const r = await q(`select ${SV} from stories s where s.user_id = $1 and s.at < $2 order by s.at desc limit 31`, [ctx.uid, before || 9e15]);
    return { items: r.slice(0, 30).map((x) => ({ ...x.v, expired: x.v.expires <= Date.now() })), next: r.length > 30 ? r[29].v.at : null };
  },
  async highlights(ctx, { userId }) {
    if (!(await canSee(ctx.uid, userId))) return { items: [] };
    const r = await q('select h.id, h.title, cardinality(h.story_ids) count, s.media, s.bg from highlights h left join stories s on s.id = h.story_ids[1] where h.user_id = $1 order by h.at', [userId]);
    return { items: r.map((h) => ({ id: h.id, title: h.title, count: h.count, cover: h.media || h.bg ? { media: h.media, bg: h.bg } : null })) };
  },
  async highlight(ctx, { id }) {
    const h = await one('select * from highlights where id = $1', [String(id)]);
    if (!h || !(await canSee(ctx.uid, h.user_id))) throw notFound();
    return { id: h.id, title: h.title, user: await who(h.user_id), items: (await q(`select ${SV} from stories s where s.id = any($2::text[]) order by array_position($2::text[], s.id)`, [ctx.uid, h.story_ids])).map((x) => x.v) };
  },
  async createHighlight(ctx, a) {
    const ids = (await q('select id from stories where user_id = $1 and id = any($2::text[]) order by at', [ctx.uid, Array.isArray(a.storyIds) ? a.storyIds.map(String) : []])).map((x) => x.id);
    if (!ids.length) throw bad('Choose at least one story.');
    if ((await one('select count(*)::int n from highlights where user_id = $1', [ctx.uid])).n >= 30) throw bad('You can have up to 30 highlights.');
    const id = rid();
    await q('insert into highlights values ($1,$2,$3,$4,$5)', [id, ctx.uid, clean(a.title, 24, true) || 'Highlights', ids, Date.now()]);
    return { id };
  },
  async deleteHighlight(ctx, { id }) { if (!(await one('delete from highlights where id = $1 and user_id = $2 returning id', [String(id), ctx.uid]))) throw forbidden(); return { ok: true }; },
  async notes(ctx) {
    return { items: (await q(`select ${CARD('u')} c, n.text, n.at, n.audience, n.style from notes n join users u on u.id = n.user_id where n.expires > $2 and (u.id = $1 or u.id in (select b from follows where a = $1 and status = 'ok')) and ${VIS('u', '$1')} and (n.audience = 'followers' or u.id = $1 or exists (select 1 from follows where a = u.id and b = $1 and status = 'ok')) order by (u.id = $1) desc, n.at desc limit 60`, [ctx.uid, Date.now()])).map((x) => ({ user: x.c, text: x.text, at: x.at, audience: x.audience, style: x.style })) };
  },
  async setNote(ctx, a) {
    const text = clean(a.text, 60, true), t = Date.now();
    if (!text) throw bad('Write a short note.');
    const st = style(a.style); if (a.song) st.song = await song(ctx.uid, a.song);
    await q('insert into notes (user_id, text, at, expires, audience, style) values ($1,$2,$3,$4,$5,$6) on conflict (user_id) do update set style = excluded.style, audience = excluded.audience, text = excluded.text, at = excluded.at, expires = excluded.expires', [ctx.uid, text, t, t + DAY, a.audience === 'mutual' ? 'mutual' : 'followers', JSON.stringify(st)]);
    return { ok: true };
  },
  async deleteNote(ctx) { await q('delete from notes where user_id = $1', [ctx.uid]); return { ok: true }; },
};
