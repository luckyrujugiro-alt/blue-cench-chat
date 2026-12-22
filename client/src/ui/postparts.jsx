import { useState, useRef, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { bus, useBus, patchPost, toast, open } from '../state.js';
import { cx, Media, Avatar, Verified } from './common.jsx';
import { Rich } from '../lib/rich.jsx';
import { timeAgo, plural } from '../lib/format.js';
import { confirmBox } from './overlays.jsx';

export async function toggleLike(p, force) {
  const want = force == null ? !p.liked : force;
  if (want === p.liked) return;
  patchPost(p.id, { liked: want, likes: Math.max(0, p.likes + (want ? 1 : -1)) });
  try {
    const r = await (want ? api.like({ id: p.id }) : api.unlike({ id: p.id }));
    patchPost(p.id, { likes: r.likes });
  } catch (e) {
    patchPost(p.id, { liked: p.liked, likes: p.likes });
    toast(e.message, 'error');
  }
}
export async function toggleSave(p) {
  const want = !p.saved;
  patchPost(p.id, { saved: want });
  try {
    await (want ? api.save({ id: p.id }) : api.unsave({ id: p.id }));
    toast(want ? 'Saved. Find it under More, then Saved.' : 'Removed from saved');
  } catch (e) {
    patchPost(p.id, { saved: p.saved });
    toast(e.message, 'error');
  }
}

export function MediaCarousel({ post, onLike }) {
  const ms = post.media;
  const ratio = Math.min(1.91, Math.max(0.8, (ms[0].w || 1) / (ms[0].h || 1)));
  const [i, setI] = useState(0);
  const [pop, setPop] = useState(0);
  const tr = useRef();
  const last = useRef(0);
  const touched = useRef(false);
  const onScroll = () => {
    const el = tr.current;
    if (!el || !el.clientWidth) return;
    const n = Math.round(el.scrollLeft / el.clientWidth);
    if (n !== i) setI(n);
  };
  const step = (d) => tr.current.scrollTo({ left: (i + d) * tr.current.clientWidth, behavior: 'smooth' });
  const like = () => { setPop((n) => n + 1); if (onLike) onLike(); };
  const tap = (e) => {
    if (e.pointerType !== 'touch') return;
    touched.current = true;
    const t = Date.now();
    if (t - last.current < 320) { like(); last.current = 0; } else last.current = t;
  };
  return (
    <div class="mc" style={{ aspectRatio: String(ratio) }} onDblClick={() => { if (!touched.current) like(); }} onPointerUp={tap}>
      <div class="mc-track" ref={tr} onScroll={onScroll} tabIndex={ms.length > 1 ? 0 : undefined} aria-label={ms.length > 1 ? 'Photos' : undefined}>
        {ms.map((m) => (
          <div class="mc-slide" key={m.id}>
            <Media m={m} alt={m.alt || 'Photo by ' + post.user.username} class={'mc-img f-' + (m.filter || 'none')} />
          </div>
        ))}
      </div>
      {pop > 0 && <span key={pop} class="heart-pop" aria-hidden="true"><I n="heart" s={88} fill sw={0} /></span>}
      {ms.length > 1 && (
        <>
          {i > 0 && <button type="button" class="mc-nav prev" onClick={() => step(-1)} aria-label="Previous photo"><I n="left" s={18} /></button>}
          {i < ms.length - 1 && <button type="button" class="mc-nav next" onClick={() => step(1)} aria-label="Next photo"><I n="right" s={18} /></button>}
          <div class="mc-dots" aria-hidden="true">{ms.map((m, k) => <i key={m.id} class={k === i ? 'on' : ''} />)}</div>
          <span class="mc-count" aria-hidden="true">{i + 1}/{ms.length}</span>
        </>
      )}
    </div>
  );
}

export function PostActions({ post: p, onComment }) {
  return (
    <div class="pact">
      <button type="button" class={cx('abtn', p.liked && 'liked')} onClick={() => toggleLike(p)} aria-pressed={p.liked} aria-label={p.liked ? 'Unlike' : 'Like'}>
        <I n="heart" s={26} fill={p.liked} />
      </button>
      <button type="button" class="abtn" onClick={onComment} aria-label="Comment"><I n="comment" s={25} /></button>
      <button type="button" class="abtn" onClick={() => open('share', p)} aria-label="Send to someone"><I n="send" s={24} /></button>
      <button type="button" class={cx('abtn', 'save', p.saved && 'on')} onClick={() => toggleSave(p)} aria-pressed={p.saved} aria-label={p.saved ? 'Remove from saved' : 'Save'}>
        <I n="bookmark" s={25} fill={p.saved} />
      </button>
    </div>
  );
}
export function LikeLine({ p }) {
  return p.likes > 0
    ? <button type="button" class="likes" onClick={() => open('likers', p)}>{plural(p.likes, 'like')}</button>
    : <span class="likes none">Be the first to like this</span>;
}

export function CommentForm({ post, replyTo, clearReply, onPosted, inputRef }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (replyTo) {
      setText('@' + (replyTo.mention || replyTo.user.username) + ' ');
      if (inputRef && inputRef.current) inputRef.current.focus();
    }
  }, [replyTo]);
  if (post.commentsOff) return <p class="muted cform-off">Comments are turned off for this post.</p>;
  async function submit(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      const c = await api.addComment({ postId: post.id, text: t, parent: replyTo ? replyTo.id : undefined });
      setText('');
      patchPost(post.id, { comments: post.comments + 1 });
      if (replyTo) bus.emit('reply', { parent: replyTo.id, comment: c });
      else if (onPosted) onPosted(c);
      if (clearReply) clearReply();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form class="cform" onSubmit={submit}>
      <input ref={inputRef} class="cinput" placeholder={replyTo ? 'Write a reply' : 'Add a comment'} maxLength={1000} value={text} onInput={(e) => setText(e.target.value)} aria-label="Add a comment" />
      {replyTo && <button type="button" class="lnk-btn quiet" onClick={() => { setText(''); clearReply(); }}>Cancel</button>}
      <button type="submit" class="lnk-btn" disabled={!text.trim() || busy}>Post</button>
    </form>
  );
}

export function CommentRow({ c, post, onReply, onRemoved, nested }) {
  const [liked, setLiked] = useState(c.liked);
  const [likes, setLikes] = useState(c.likes);
  const [reps, setReps] = useState(null);
  const [nrep, setNrep] = useState(c.replies);
  const [loading, setLoading] = useState(false);
  useBus('reply', (d) => {
    if (d.parent !== c.id) return;
    setNrep((n) => n + 1);
    setReps((r) => (r ? [...r, d.comment] : r));
  });
  async function like() {
    const want = !liked;
    setLiked(want);
    setLikes((n) => Math.max(0, n + (want ? 1 : -1)));
    try { await (want ? api.likeComment({ id: c.id }) : api.unlikeComment({ id: c.id })); } catch (e) { setLiked(!want); setLikes((n) => Math.max(0, n + (want ? -1 : 1))); toast(e.message, 'error'); }
  }
  async function showReplies() {
    setLoading(true);
    try { setReps((await api.comments({ postId: post.id, parent: c.id })).items); } catch (e) { toast(e.message, 'error'); } finally { setLoading(false); }
  }
  async function del() {
    if (!(await confirmBox({ title: 'Delete this comment?', text: nested ? '' : 'Replies to it are deleted too.', ok: 'Delete', danger: true }))) return;
    try { await api.deleteComment({ id: c.id }); onRemoved(c, 1 + (nested ? 0 : nrep)); } catch (e) { toast(e.message, 'error'); }
  }
  return (
    <div class={cx('cm', nested && 'nested')}>
      <a href={'#/u/' + c.user.username} aria-label={c.user.username}><Avatar user={c.user} size={nested ? 26 : 34} /></a>
      <div class="cm-body">
        <p>
          <a class="uname" href={'#/u/' + c.user.username}>{c.user.username}{c.user.verified && <Verified k={c.user.verified} />}</a> <span class="cm-t"><Rich text={c.text} /></span>
        </p>
        <div class="cm-meta">
          <span>{timeAgo(c.at)}</span>
          {likes > 0 && <span>{plural(likes, 'like')}</span>}
          <button type="button" onClick={() => onReply(c, nested ? c.user.username : undefined)}>Reply</button>
          {c.canDelete && <button type="button" onClick={del}>Delete</button>}
        </div>
        {!nested && nrep > 0 && !reps && <button type="button" class="cm-more" onClick={showReplies}>{loading ? 'Loading replies' : 'View ' + plural(nrep, 'reply', 'replies')}</button>}
        {reps && reps.map((r) => (
          <CommentRow key={r.id} c={r} post={post} nested onReply={(_, mention) => onReply(c, mention)} onRemoved={(rc) => { setReps((x) => x.filter((y) => y.id !== rc.id)); setNrep((n) => Math.max(0, n - 1)); onRemoved(rc, 1, true); }} />
        ))}
      </div>
      <button type="button" class={cx('cm-like', liked && 'liked')} onClick={like} aria-pressed={liked} aria-label={liked ? 'Unlike comment' : 'Like comment'}>
        <I n="heart" s={15} fill={liked} />
      </button>
    </div>
  );
}
