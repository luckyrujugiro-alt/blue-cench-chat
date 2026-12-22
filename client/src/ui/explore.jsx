import { useState, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, bus, useBus, useLoad, useInfinite, openPost, toast, open, go } from '../state.js';
import { cx, Img, Avatar, Skeleton, Sentinel, Empty, UserRow, FollowButton, PageHead, useDebounced } from './common.jsx';
import { Suggestions } from './feed.jsx';
import { ProductGrid } from './business.jsx';
import { plain } from '../lib/rich.jsx';
import { count, plural } from '../lib/format.js';

export function PostGrid({ L, empty }) {
  return (
    <>
      <div class="grid">
        {L.items.map((p) => (
          <a key={p.id} class="tile" href={'#/p/' + p.id} aria-label={'Post by ' + p.user.username + (p.caption ? ': ' + p.caption.slice(0, 60) : '')}
            onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); openPost(p.id); } }}>
            {p.media.length ? <Img id={p.media[0].poster || p.media[0].id} alt={p.media[0].alt || ''} class={'f-' + (p.media[0].filter || 'none')} /> : <span class="tile-t"><span>{plain(p.caption)}</span></span>}
            {p.media[0]?.type === 'video' ? <span class="tile-multi"><I n="play" s={18} fill /></span> : p.media.length > 1 && <span class="tile-multi"><I n="images" s={18} /></span>}
            <span class="tile-hov">
              <b><I n="heart" s={18} fill /> {count(p.likes)}</b>
              <b><I n="comment" s={18} fill /> {count(p.comments)}</b>
            </span>
          </a>
        ))}
      </div>
      <Sentinel L={L} empty={empty} />
    </>
  );
}

function People({ q }) {
  const [filter, setFilter] = useState('');
  const L = useInfinite(async (cur) => { const r = await api.search({ q, offset: cur || 0, filter }); return { items: r.users, next: r.next, tags: r.tags }; }, [q, filter]);
  const tags = L.extra?.tags || [], keep = (u) => api.addRecent({ q: u ? u.username : q, userId: u?.id }).catch(() => {});
  return (<>
      <div class="pills">{[['', 'Everyone'], ['following', 'Following'], ['verified', 'Verified']].map(([v, l]) => <button key={v} type="button" class={cx('pill', filter === v && 'on')} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>)}</div>
      {!filter && tags.map((t) => <a key={t.tag} class="urow-main tagrow" href={'#/tag/' + encodeURIComponent(t.tag)} onClick={() => keep()}><span class="tag-ic">#</span><span class="urow-t"><b>{t.tag}</b><span class="muted">{plural(t.count, 'post')}</span></span></a>)}
      {L.items.map((u) => <div key={u.id} onClickCapture={() => keep(u)}><UserRow user={u} sub={u.name + ', ' + plural(u.followers, 'follower')} right={<FollowButton user={u} relation={u.relation} small />} /></div>)}
      <Sentinel L={L} empty={tags.length ? null : <Empty icon="search" title={'No matches for \u201c' + q + '\u201d'} text="Try a username, a name or a #tag." />} />
  </>);
}
const NONE = (q) => <Empty icon="search" title={'No matches for \u201c' + q + '\u201d'} text="Try another word." />;
function Groups({ q }) {
  const R = useLoad(() => api.searchAll({ q, kind: 'groups' }), [q]);
  if (!R.data) return <Skeleton n={4} />;
  return R.data.items.length ? R.data.items.map((g) => <div class="urow" key={g.id}><Avatar user={{ name: g.title, username: g.title, avatar: g.photo }} size={46} /><span class="urow-t"><b>{g.title}</b><span class="muted">{plural(g.n, 'member')}{g.about && '. ' + g.about}</span></span><button type="button" class={cx('btn sm end', g.joined ? 'ghost' : 'primary')} onClick={() => api.joinGroup({ id: g.id }).then((r) => go('#/messages/' + r.id), (e) => toast(e.message, 'error'))}>{g.joined ? 'Open' : 'Join'}</button></div>) : <Empty icon="users" title="No public group with that name" text="Private groups never show up here. Ask a member for the invite link." />;
}
function Stories({ q }) {
  const R = useLoad(() => api.searchAll({ q, kind: 'stories' }), [q]);
  if (!R.data) return <Skeleton n={4} />;
  return R.data.items.length ? R.data.items.map((u) => <button type="button" class="urow-main pick" key={u.id} onClick={() => open('stories', { userId: u.id })}><Avatar user={u} size={50} ring={1} n={u.n} /><span class="urow-t"><b>{u.username}</b><span class="muted">{u.n === 1 ? '1 story' : u.n + ' stories'}</span></span></button>) : NONE(q);
}
function Posts({ q }) { const L = useInfinite((cur) => api.explore({ q, offset: cur || 0 }), [q], { posts: true }); return <PostGrid L={L} empty={NONE(q)} />; }
function Products({ q }) { return <ProductGrid q={q} empty={NONE(q)} />; }
const TABS = { People, Posts, Groups, Stories, Products };
function Results({ q }) {
  const [tab, setTab] = useState('People'), T = TABS[tab];
  return <div class="sres"><div class="seg-tabs" role="tablist">{Object.keys(TABS).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} class={cx('tab', tab === t && 'on')} onClick={() => setTab(t)}>{t}</button>)}</div><T q={q} key={tab} /></div>;
}
function Recent({ pick }) {
  const R = useLoad(() => api.recent(), []), items = R.data ? R.data.items : [], clear = (q) => api.clearRecent({ q }).then(R.reload, (e) => toast(e.message, 'error'));
  return (
    <div class="sres">
      {items.length > 0 && <div class="row-h"><h2 class="sect">Recent</h2><button type="button" class="lnk-btn" onClick={() => clear()}>Clear all</button></div>}
      {items.map((x) => <div class="urow" key={x.q}>{x.user ? <UserRow user={x.user} size={40} /> : <button type="button" class="urow-main" onClick={() => pick(x.q)}><span class="tag-ic sm"><I n="clock" s={18} /></span><b>{x.q}</b></button>}<button type="button" class="ibtn sm end" onClick={() => clear(x.q)} aria-label={'Remove ' + x.q}><I n="x" s={16} /></button></div>)}
      <Suggestions limit={10} title="Suggested for you" />
    </div>
  );
}

export function ExplorePage() {
  const [q, setV] = useState(app.q || ''), [focus, setFocus] = useState(false), setQ = (x) => { app.q = x; setV(x); bus.emit('q', x); }, dq = useDebounced(q.trim(), 250);
  useBus('q', setV); useBus('qfocus', () => setFocus(true));
  useEffect(() => () => { app.q = ''; bus.emit('q', ''); }, []);
  const L = useInfinite((cur) => api.explore({ offset: cur || 0 }), [], { posts: true });
  return (
    <div class="explore">
      <div class="searchbar only-s">
        <I n="search" s={18} />
        <input type="search" placeholder="Search" value={q} onFocus={() => setFocus(true)} onInput={(e) => setQ(e.target.value)} aria-label="Search people and tags" />
        {(q || focus) && <button type="button" class="ibtn sm" onClick={() => { setQ(''); setFocus(false); }} aria-label="Close search"><I n="x" s={16} /></button>}
      </div>
      {dq ? <Results q={dq} /> : focus ? <Recent pick={setQ} /> : <PostGrid L={L} empty={<Empty icon="compass" title="Nothing to explore yet" text="Public posts from people on Blue Cench show up here." />} />}
    </div>
  );
}

export function TagPage({ tag }) {
  const L = useInfinite((cur) => api.tag({ tag, offset: cur || 0 }), [tag], { posts: true });
  const total = L.extra ? L.extra.count : null;
  return (
    <div class="tagpage">
      <header class="tag-h">
        <span class="tag-ic big">#</span>
        <div>
          <h1>{tag}</h1>
          {total != null && <p class="muted">{plural(total, 'post')}</p>}
        </div>
      </header>
      <PostGrid L={L} empty={<Empty icon="search" title="No posts with this tag yet" text="Be the first: add it to a caption." />} />
    </div>
  );
}

export function SavedPage() {
  const L = useInfinite((cur) => api.saved({ offset: cur || 0 }), [], { posts: true });
  return (
    <div class="saved">
      <PageHead title="Saved" />
      <PostGrid L={L} empty={<Empty icon="bookmark" title="Nothing saved yet" text="Tap the bookmark under a post to keep it here. Only you can see this." />} />
    </div>
  );
}
