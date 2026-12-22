import { useState, useRef, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { nav, useLoad, useInfinite, useBus, patchPost, go, closePost, open } from '../state.js';
import { cx, Avatar, StoryAvatar, Verified, Spinner, ErrorBox, Sentinel } from './common.jsx';
import { markViewed } from './feed.jsx';
import { MediaCarousel, PostActions, LikeLine, CommentForm, CommentRow, toggleLike } from './postparts.jsx';
import { Rich } from '../lib/rich.jsx';
import { SongChip } from './song.jsx';
import { textStyle } from './storyart.jsx';
import { timeAgo, fullDate } from '../lib/format.js';

function PostBody({ p, modal }) {
  const [replyTo, setReplyTo] = useState(null);
  const inputRef = useRef();
  const L = useInfinite((cur) => api.comments({ postId: p.id, after: cur }), [p.id]);
  useEffect(() => {
    markViewed(p); if (nav.focus) { nav.focus = false; if (inputRef.current) inputRef.current.focus(); }
  }, []);
  const removed = (c, n, nested) => {
    if (!nested) L.remove(c.id);
    patchPost(p.id, { comments: Math.max(0, p.comments - n) });
  };
  return (
    <div class={cx('pv', modal && 'modal', !p.media.length && 'words')}>
      {p.media.length > 0 && <div class="pv-media">
        <MediaCarousel post={p} onLike={() => toggleLike(p, true)} />
      </div>}
      <div class="pv-side">
        <header class="pv-h">
          <StoryAvatar user={p.user} size={36} ring={p.user.ring} />
          <div class="pv-who">
            <a class="uname" href={'#/u/' + p.user.username}>{p.user.username}{p.user.verified && <Verified k={p.user.verified} />}</a>
            {p.location && <span class="loc">{p.location}</span>}
          </div>
          <button type="button" class="ibtn" onClick={() => open('postMenu', p)} aria-label="More options"><I n="more" /></button>
        </header>
        <div class="pv-scroll">
          {p.song && <SongChip s={p.song} id={'v' + p.id} />}{!p.media.length && p.style?.bg && <p class={cx('ptext big card-t', p.style.bg)} style={textStyle(p.style)}>{p.caption}</p>}
          {(p.caption || !L.items.length) && (
            <div class="cm cap-row">
              <a href={'#/u/' + p.user.username} aria-label={p.user.username}><Avatar user={p.user} size={34} /></a>
              <div class="cm-body">
                <p>
                  <a class="uname" href={'#/u/' + p.user.username}>{p.user.username}</a> <span class="cm-t cap-t"><Rich text={p.caption || ''} /></span>
                </p>
                <div class="cm-meta"><span title={fullDate(p.at)}>{timeAgo(p.at)}</span>{p.edited ? <span>Edited</span> : null}</div>
              </div>
            </div>
          )}
          {L.items.map((c) => (
            <CommentRow key={c.id} c={c} post={p} onRemoved={removed} onReply={(cm, mention) => setReplyTo({ id: cm.id, user: cm.user, mention })} />
          ))}
          <Sentinel L={L} />
        </div>
        <div class="pv-foot">
          <PostActions post={p} onComment={() => inputRef.current && inputRef.current.focus()} />
          <LikeLine p={p} />
          <time class="pv-time" dateTime={new Date(p.at).toISOString()}>{fullDate(p.at)}</time>
          <CommentForm post={p} inputRef={inputRef} replyTo={replyTo} clearReply={() => setReplyTo(null)} onPosted={(c) => L.setItems((it) => [...it, c])} />
        </div>
      </div>
    </div>
  );
}

export function PostView({ id, modal }) {
  const P = useLoad(() => api.post({ id }), [id]);
  useBus('post', (d) => d.id === id && P.set((p) => (p ? { ...p, ...d.patch } : p)));
  useBus('gone', (d) => { if (d.kind === 'post' && d.id === id) { if (modal) closePost(); else go('#/'); } });
  if (P.error && !P.data) {
    return (
      <div class="pv pv-err">
        <ErrorBox error={P.error} retry={P.reload} />
        <button type="button" class="btn ghost" onClick={() => (modal ? closePost() : go('#/'))}>Go back</button>
      </div>
    );
  }
  if (!P.data) return <div class="pv pv-load"><Spinner /></div>;
  return <PostBody p={P.data} modal={modal} />;
}
