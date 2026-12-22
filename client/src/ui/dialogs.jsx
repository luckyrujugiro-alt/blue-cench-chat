import { useState, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, openOverlay, openers, useInfinite, toast, go, patchPost, bus } from '../state.js';
import { cx, Avatar, Spinner, Sentinel, UserRow, FollowButton, useDebounced, Verified, copyText, postLink } from './common.jsx';
import { Dialog, confirmBox, actionSheet } from './overlays.jsx';
import { Audience } from './composer.jsx';
import { count } from '../lib/format.js';

// ---------- a list of people (followers, following, likes, story viewers) ----------
function UsersDialog({ title, close, fetchPage, searchable, empty }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const L = useInfinite((cur) => fetchPage(cur, dq), [dq]);
  return (
    <Dialog title={title} close={close}>
      {searchable && (
        <div class="dlg-search">
          <I n="search" s={18} />
          <input type="search" placeholder="Search" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search" />
        </div>
      )}
      <div class="ulist">
        {L.items.map((u) => (
          <UserRow key={u.id} user={u} right={u.relation && u.relation !== 'self' ? <FollowButton user={u} relation={u.relation} small /> : null} />
        ))}
        <Sentinel L={L} empty={<p class="muted pad">{empty || 'Nobody here yet.'}</p>} />
      </div>
    </Dialog>
  );
}
openers.users = (a) => openOverlay(({ close }) => <UsersDialog {...a} close={close} />, { label: a.title });
openers.followers = (u) => openers.users({ title: 'Followers', searchable: true, empty: 'No followers yet.', fetchPage: (cur, q) => api.followers({ userId: u.id, offset: cur || 0, q }).then((r) => ({ items: r.items, next: r.next })) });
openers.following = (u) => openers.users({ title: 'Following', searchable: true, empty: 'Not following anyone yet.', fetchPage: (cur, q) => api.following({ userId: u.id, offset: cur || 0, q }).then((r) => ({ items: r.items, next: r.next })) });
openers.likers = (post) => openers.users({ title: 'Likes', empty: 'No likes yet.', fetchPage: () => api.likers({ id: post.id }).then((r) => ({ items: r.items, next: null })) });
openers.viewers = (story) =>
  openers.users({
    title: 'Seen by',
    empty: 'No views yet.',
    fetchPage: () => api.storyViewers({ id: story.id }).then((r) => ({ items: r.items.map((x) => ({ ...x.user, relation: 'self', name: (x.react ? x.react + '  ' : '') + x.user.name })), next: null })),
  });

// ---------- send a post to someone ----------
function ShareDialog({ post, close }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [sent, setSent] = useState({});
  const [busy, setBusy] = useState('');
  const [text, setText] = useState('');
  const L = useInfinite(
    async () => {
      if (dq.trim()) return { items: (await api.search({ q: dq })).users, next: null };
      const [c, f] = await Promise.all([api.convs(), api.following({ userId: app.me.id, offset: 0 })]);
      const seen = new Set();
      const chats = c.items.map((x) => (x.kind === 'group' ? { id: x.id, conv: true, name: x.title, username: x.title, avatar: x.photo } : x.user));
      const items = [...chats, ...f.items].filter((u) => u.id && !seen.has(u.id) && seen.add(u.id));
      return { items, next: null };
    },
    [dq]
  );
  async function send(u) {
    setBusy(u.id);
    try {
      const to = u.conv ? { convId: u.id } : { userId: u.id };
      await api.send({ ...to, kind: 'post', ref: post.id });
      if (text.trim()) await api.send({ ...to, kind: 'text', text });
      setSent((s) => ({ ...s, [u.id]: true }));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  }
  return (
    <Dialog title="Send to" close={close} footer={<input class="fld" placeholder="Add a message (optional)" maxLength={500} value={text} onInput={(e) => setText(e.target.value)} aria-label="Message" />}>
      <div class="dlg-search">
        <I n="search" s={18} />
        <input type="search" placeholder="Search people" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search people" />
      </div>
      <div class="ulist">
        {L.items.map((u) => (
          <UserRow key={u.id} user={u} sub={u.conv ? 'Group' : u.name} right={<button type="button" class={cx('btn sm', sent[u.id] ? 'ghost' : 'primary')} disabled={busy === u.id || sent[u.id]} onClick={() => send(u)}>{sent[u.id] ? 'Sent' : 'Send'}</button>} />
        ))}
        <Sentinel L={L} empty={<p class="muted pad">No one to send to yet. Follow someone first.</p>} />
      </div>
    </Dialog>
  );
}
openers.share = (post) => openOverlay(({ close }) => <ShareDialog post={post} close={close} />, { label: 'Send to' });

// ---------- report ----------
const REASONS = ['Spam or scam', 'Nudity or sexual content', 'Hate or harassment', 'Violence or dangerous acts', 'False information', 'Something else'];
openers.report = ({ kind, id, what }) =>
  openOverlay(
    ({ close }) => (
      <Dialog title={'Report ' + (what || kind)} close={close}>
        <p class="muted pad">Why are you reporting this? A moderator will review it. The other person does not see your report.{kind === 'message' && ' Only this one message is shared with the moderators.'}</p>
        {REASONS.map((r) => (
          <button key={r} type="button" class="sheet-i" onClick={async () => {
            try { await api.report({ kind, id, reason: r }); close(); toast('Thanks. We will take a look.'); } catch (e) { toast(e.message, 'error'); }
          }}>{r}</button>
        ))}
      </Dialog>
    ),
    { label: 'Report' }
  );

// ---------- edit a post ----------
openers.editPost = (post) =>
  openOverlay(
    ({ close }) => {
      const [caption, setCaption] = useState(post.caption);
      const [location, setLocation] = useState(post.location);
      const [off, setOff] = useState(post.commentsOff), [aud, setAud] = useState(post.audience);
      const [busy, setBusy] = useState(false);
      async function save() {
        setBusy(true);
        try {
          const p = await api.editPost({ id: post.id, caption, location, commentsOff: off, audience: aud });
          patchPost(post.id, { caption: p.caption, location: p.location, commentsOff: p.commentsOff, audience: p.audience, edited: p.edited });
          close();
          toast('Post updated');
        } catch (e) { toast(e.message, 'error'); setBusy(false); }
      }
      return (
        <Dialog title="Edit post" close={close} footer={<button type="button" class="btn primary block" disabled={busy} onClick={save}>Save changes</button>}>
          <div class="form">
            <label class="lbl" for="ep-c">Caption</label>
            <textarea id="ep-c" class="fld" rows={5} maxLength={2200} value={caption} onInput={(e) => setCaption(e.target.value)} data-autofocus />
            <label class="lbl" for="ep-l">Location</label>
            <input id="ep-l" class="fld" maxLength={80} value={location} onInput={(e) => setLocation(e.target.value)} />
            <Audience v={aud} set={setAud} />
            <label class="switch-row"><span>Turn off commenting</span><input type="checkbox" class="switch" checked={off} onChange={(e) => setOff(e.target.checked)} /></label>
          </div>
        </Dialog>
      );
    },
    { label: 'Edit post' }
  );

// ---------- the ... menu of a post ----------
openers.postMenu = (p) => {
  const mine = app.me && p.user.id === app.me.id;
  actionSheet(
    [
      { label: 'Go to post', icon: 'image', onClick: () => go('#/p/' + p.id) },
      { label: 'Copy link', icon: 'link', onClick: () => copyText(postLink(p.id)) },
      mine && { label: 'Edit', icon: 'edit', onClick: () => openers.editPost(p) },
      mine && {
        label: p.commentsOff ? 'Turn on commenting' : 'Turn off commenting',
        icon: 'comment',
        onClick: async () => {
          try { const r = await api.editPost({ id: p.id, commentsOff: !p.commentsOff }); patchPost(p.id, { commentsOff: r.commentsOff }); toast(r.commentsOff ? 'Commenting is off' : 'Commenting is on'); } catch (e) { toast(e.message, 'error'); }
        },
      },
      !mine && { label: 'Report', icon: 'flag', danger: true, onClick: () => openers.report({ kind: 'post', id: p.id, what: 'post' }) },
      (mine || app.me.admin) && {
        label: 'Delete',
        icon: 'trash',
        danger: true,
        onClick: async () => {
          if (!(await confirmBox({ title: 'Delete this post?', text: 'This removes the photos, likes and comments. It cannot be undone.', ok: 'Delete', danger: true }))) return;
          try { await api.deletePost({ id: p.id }); bus.emit('gone', { kind: 'post', id: p.id }); toast('Post deleted'); } catch (e) { toast(e.message, 'error'); }
        },
      },
    ],
    'Post by ' + p.user.username + (mine && p.views != null ? ', seen by ' + count(p.views) : '')
  );
};
