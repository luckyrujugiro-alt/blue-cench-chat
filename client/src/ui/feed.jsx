import { useState, useRef, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, bus, nav, useBus, useLoad, useInfinite, open, openPost } from '../state.js';
import { Quick, Start } from './dash.jsx';
import { cx, Img, Avatar, StoryAvatar, Verified, Sentinel, Spinner, Empty, UserRow, FollowButton } from './common.jsx';
import { MediaCarousel, PostActions, LikeLine, CommentForm, toggleLike } from './postparts.jsx';
import { Rich } from '../lib/rich.jsx';
import { SongChip } from './song.jsx';
import { textStyle } from './storyart.jsx';
import { timeAgo, fullDate, plural } from '../lib/format.js';

export function StoriesTray() {
  const T = useLoad(() => api.storiesTray(), []);
  useBus('seen', () => T.reload());
  useBus('story-posted', () => T.reload());
  useBus('remote', () => T.reload());
  useBus('tray-refresh', () => T.reload());
  useBus('route', () => nav.route.name === 'home' && T.reload());
  const items = T.data ? T.data.items : [];
  const mine = items.find((x) => x.user.id === app.me.id);
  const others = items.filter((x) => x.user.id !== app.me.id);
  return (
    <div class="tray" role="list" aria-label="Stories">
      <div class="tray-i" role="listitem">
        <div class="tray-av">
          <button type="button" class="av-btn" onClick={() => (mine ? open('stories', { userId: app.me.id }) : open('storyComposer'))} aria-label={mine ? 'View your story' : 'Add to your story'}>
            <Avatar user={app.me} size={66} ring={mine ? 1 : 0} n={mine ? mine.count : 1} />
          </button>
          <button type="button" class="tray-plus" onClick={() => open('storyComposer')} aria-label="Add to your story"><I n="plus" s={14} sw={3} /></button>
        </div>
        <span class="tray-n">Your story</span>
      </div>
      {others.map((x) => (
        <div class="tray-i" role="listitem" key={x.user.id}>
          <button type="button" class="av-btn" onClick={() => open('stories', { userId: x.user.id })} aria-label={'View the story of ' + x.user.username + (x.unseen ? ', new' : '')}>
            <Avatar user={x.user} size={66} ring={x.unseen ? 1 : 2} n={x.count} />
          </button>
          <span class="tray-n">{x.user.username}</span>
        </div>
      ))}
      {T.loading && !T.data && <Spinner />}
    </div>
  );
}

// Counts a post as seen after a second on screen. Sent in small groups.
const seenIds = new Set(); let wait = [], vt = 0;
export function markViewed(p) { if (p.user.id === app.me?.id || seenIds.has(p.id)) return; seenIds.add(p.id); wait.push(p.id); clearTimeout(vt); vt = setTimeout(() => { const ids = wait; wait = []; api.viewed({ ids }).catch(() => {}); }, 1500); }
function useOnScreen(fn) {
  const ref = useRef();
  useEffect(() => { if (!ref.current || !window.IntersectionObserver) return; let t; const io = new IntersectionObserver((es) => { clearTimeout(t); if (es[0].isIntersecting) t = setTimeout(fn, 1000); }, { threshold: 0.5 }); io.observe(ref.current); return () => { clearTimeout(t); io.disconnect(); }; }, []);
  return ref;
}
function Promo() {
  const A = useLoad(() => api.ad(), []), a = A.data, ref = useRef();
  useEffect(() => { if (!a) return; const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); api.adEvent({ id: a.ad, kind: 'view' }).catch(() => {}); } }, { threshold: 0.5 }); io.observe(ref.current); return () => io.disconnect(); }, [a && a.ad]);
  if (!a) return null;
  return <article class="post promo" ref={ref}><header class="post-h"><a class="av-btn" href={'#/u/' + a.owner.username} aria-label={a.owner.name}><Avatar user={a.owner} size={38} /></a><div class="post-who"><a class="uname" href={'#/u/' + a.owner.username}>{a.owner.name}{a.owner.verified && <Verified k={a.owner.verified} />}</a><span class="loc">Promoted</span></div></header><a class="promo-b" href={'#/product/' + a.id} onClick={() => api.adEvent({ id: a.ad, kind: 'click' }).catch(() => {})}><Img id={a.media[0].poster || a.media[0].id} alt={a.title} /><span><b>{a.title}</b><small>{a.price || 'Ask for the price'}</small></span><em class="btn primary sm">See it</em></a></article>;
}

export function PostCard({ post: p }) {
  const [seen, setSeen] = useState(false);
  useBus('seen', (d) => d && d.userId === p.user.id && setSeen(true));
  const [more, setMore] = useState(false);
  const long = p.caption.length > 130 || p.caption.split('\n').length > 2;
  const ring = p.user.ring === 1 && seen ? 2 : p.user.ring;
  const openIt = (focus) => openPost(p.id, focus), ref = useOnScreen(() => markViewed(p)), words = !p.media.length;
  return (
    <article class={cx('post', words && 'words')} ref={ref}>
      <header class="post-h">
        <StoryAvatar user={p.user} size={38} ring={ring} />
        <div class="post-who">
          <a class="uname" href={'#/u/' + p.user.username}>{p.user.username}{p.user.verified && <Verified k={p.user.verified} />}</a>
          {p.location && <span class="loc">{p.location}</span>}
        </div>
        {p.audience === 'followers' && <span class="ago" title="Only followers can see this"><I n="users" s={15} /></span>}
        <time class="ago" title={fullDate(p.at)} dateTime={new Date(p.at).toISOString()}>{timeAgo(p.at)}</time>
        <button type="button" class="ibtn" onClick={() => open('postMenu', p)} aria-label="More options"><I n="more" /></button>
      </header>
      {words ? <p class={cx('ptext', p.caption.length < 90 && 'big', p.style?.bg && 'card-t', p.style?.bg)} style={textStyle(p.style)} onDblClick={() => toggleLike(p, true)}><Rich text={p.caption} /></p> : <MediaCarousel post={p} onLike={() => toggleLike(p, true)} />}
      {p.song && <SongChip s={p.song} id={p.id} />}
      <PostActions post={p} onComment={() => openIt(true)} />
      <div class="post-info">
        <LikeLine p={p} />
        {p.caption && !words && (
          <p class={cx('cap', long && !more && 'clamp')}>
            <a class="uname" href={'#/u/' + p.user.username}>{p.user.username}</a> <Rich text={p.caption} />
          </p>
        )}
        {long && !more && !words && <button type="button" class="cap-more" onClick={() => setMore(true)}>more</button>}
        {p.comments > 0 && (
          <a class="allc" href={'#/p/' + p.id} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openIt(); } }}>
            {p.comments === 1 ? 'View 1 comment' : 'View all ' + p.comments + ' comments'}
          </a>
        )}
      </div>
      <CommentForm post={p} />
    </article>
  );
}

export function Suggestions({ limit = 5, title, card }) {
  const S = useLoad(() => api.suggestions(), []);
  const items = S.data ? S.data.items.slice(0, limit) : [];
  if (!items.length) return null;
  return (
    <section class={card ? 'rcard' : 'sugg'}>
      {title && (card ? <header><h2>{title}</h2></header> : <h3>{title}</h3>)}
      {items.map((u) => <UserRow key={u.id} user={u} sub={u.mutual || plural(u.followers, 'follower')} size={40} right={<FollowButton user={u} relation="none" small />} />)}
    </section>
  );
}

export function HomePage() {
  const L = useInfinite((cur) => api.feed({ before: cur }), [], { posts: true });
  const stamp = useRef(Date.now());
  const stale = useRef(false);
  const fresh = () => { stamp.current = Date.now(); stale.current = false; L.refresh(); bus.emit('tray-refresh'); };
  useBus('newpost', (p) => L.setItems((it) => [p, ...it]));
  useBus('home-tap', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); fresh(); });
  // following or unfollowing someone changes the feed: refresh it the next time Home is shown
  useBus('rel', () => { stale.current = true; });
  useBus('route', () => { if (nav.route.name === 'home' && (stale.current || Date.now() - stamp.current > 90000)) fresh(); });
  return (
    <div class="feed">
      <Quick />
      <StoriesTray />
      <button type="button" class="say" onClick={() => open('composer')}><Avatar user={app.me} size={38} /><span>Share something, {app.me.name.split(' ')[0]}</span><I n="image" s={20} /></button>
      <Start />
      {L.items.map((p, i) => <><PostCard key={p.id} post={p} />{i === Math.min(2, L.items.length - 1) && <Promo key="promo" />}</>)}
      <Sentinel
        L={L}
        empty={
          <div class="feed-empty">
            <Empty icon="users" title="Your feed is quiet" text="Follow a few people and their posts will show up here.">
              <a class="btn primary" href="#/explore">Find people and posts</a>
            </Empty>
            <Suggestions limit={6} title="People you may know" />
          </div>
        }
      />
    </div>
  );
}
