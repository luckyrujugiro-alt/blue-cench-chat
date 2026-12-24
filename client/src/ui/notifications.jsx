import { useState, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, bus, useInfinite, toast, openPost } from '../state.js';
import { cx, Img, Avatar, Verified, Sentinel, Empty, FollowButton, PageHead } from './common.jsx';
import { timeAgo } from '../lib/format.js';

const TEXT = {
  follow: 'started following you.',
  request: 'asked to follow you.',
  accept: 'accepted your follow request.',
  like: 'liked your post.',
  comment: 'commented:',
  reply: 'replied to your comment:',
  mention: 'mentioned you:',
  gmention: 'mentioned you in a group.',
  remind: 'Reminder:',
  sreact: 'reacted to your story',
  gadd: 'added you to a group:',
  claim: 'answered your reward request:',
  ad: 'checked your promotion:',
};

const OWN = { tick: (n) => [n.text === 'gold' ? 'You have the golden tick.' : 'You have the blue tick.', 'Your account is also suggested to more people for 7 days.'], pro: (n) => (n.text === 'ends' ? ['Your Cench Pro ends soon.', 'Add more time to keep your styles.'] : n.text === 'declined' ? ['Your Pro payment was not found.', 'Check it and send it again, or write to the owner.'] : ['Cench Pro is on.', n.text]), remind: (n) => ['Reminder.', n.text] };
function Row({ n }) { const o = OWN[n.type]?.(n); return o ? <a class={cx('nrow', !n.read && 'new')} href={n.link}><span class="tag-ic">{n.type === 'tick' ? <Verified k={n.text === 'gold' ? 'gold' : true} /> : <I n={n.type === 'remind' ? 'bell' : 'crown'} s={22} />}</span><p class="nrow-t"><b>{o[0]}</b> {o[1]} <time class="muted">{timeAgo(n.at)}</time></p></a> : n.user ? <UserNote n={n} /> : <a class={cx('nrow', !n.read && 'new')} href={n.link || '#/rewards'}><span class="tag-ic"><I n="award" s={22} /></span><p class="nrow-t"><b>You unlocked an achievement:</b> {n.text} <time class="muted">{timeAgo(n.at)}</time></p></a>; }
function UserNote({ n }) {
  const [state, setState] = useState(n.pending ? 'pending' : 'done');
  async function answer(accept) {
    try {
      await (accept ? api.acceptFollow({ userId: n.user.id }) : api.declineFollow({ userId: n.user.id }));
      setState(accept ? 'accepted' : 'declined');
      bus.emit('badges-refresh');
    } catch (e) { toast(e.message, 'error'); }
  }
  const showFollow = (n.type === 'follow' || n.type === 'accept') && n.relation !== 'self';
  return (
    <div class={cx('nrow', !n.read && 'new')}>
      <a class="nrow-av" href={'#/u/' + n.user.username} aria-label={n.user.username}><Avatar user={n.user} size={46} /></a>
      <p class="nrow-t">
        <a class="uname" href={'#/u/' + n.user.username}>{n.user.username}{n.user.verified && <Verified k={n.user.verified} />}</a> {TEXT[n.type] || ''}{' '}
        {n.text && <span class="muted">{n.text}</span>} <time class="muted">{timeAgo(n.at)}</time>
      </p>
      <div class="nrow-r">
        {n.type === 'request' && state === 'pending' && (
          <>
            <button type="button" class="btn primary sm" onClick={() => answer(true)}>Confirm</button>
            <button type="button" class="btn ghost sm" onClick={() => answer(false)}>Delete</button>
          </>
        )}
        {n.type === 'request' && state === 'accepted' && <span class="muted">Confirmed</span>}
        {n.type === 'request' && state === 'declined' && <span class="muted">Deleted</span>}
        {showFollow && <FollowButton user={{ ...n.user, followedBy: true }} relation={n.relation} small />}
        {n.link && <a class="btn ghost sm" href={n.link}>Open</a>}
        {n.post && (
          <a class="nrow-th" href={'#/p/' + n.post.id} onClick={(e) => { e.preventDefault(); openPost(n.post.id); }} aria-label="Open the post">
            {n.post.media ? <Img id={n.post.media.poster || n.post.media.id} alt="" class={'f-' + (n.post.media.filter || 'none')} /> : <span class="tile-t"><I n="type" s={18} /></span>}
          </a>
        )}
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const L = useInfinite((cur) => api.notifs({ before: cur }), []);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!L.loading && L.items.length && !done) {
      setDone(true);
      api.readNotifs().then(() => bus.emit('badges-refresh')).catch(() => {});
    }
  }, [L.loading, L.items.length]);
  const fresh = L.items.filter((n) => !n.read);
  const older = L.items.filter((n) => n.read);
  return (
    <div class="notifs">
      <PageHead title="Notifications" right={<a class="ibtn" href="#/settings" aria-label="Notification settings"><I n="sliders" s={20} /></a>} />
      {fresh.length > 0 && <h2 class="sect">New</h2>}
      {fresh.map((n) => <Row key={n.id} n={n} />)}
      {older.length > 0 && fresh.length > 0 && <h2 class="sect">Earlier</h2>}
      {older.map((n) => <Row key={n.id} n={n} />)}
      <Sentinel L={L} empty={<Empty icon="bell" title="No notifications yet" text="Likes, comments and new followers will show up here." />} />
    </div>
  );
}
