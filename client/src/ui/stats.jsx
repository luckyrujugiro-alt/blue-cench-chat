import { useState } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { useLoad, openPost, toast } from '../state.js';
import { cx, PageHead, Skeleton, ErrorBox, Img, Empty } from './common.jsx';
import { count } from '../lib/format.js';

const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export function Area({ title, data, from, unit }) {
  const [at, setAt] = useState(null), top = Math.max(4, ...data), W = 600, H = 130, x = (i) => (i / (data.length - 1)) * W, y = (v) => H - 4 - (v / top) * (H - 16), sum = data.reduce((a, b) => a + b, 0);
  const line = data.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
  return (
    <figure class="chart"><figcaption><b>{title}</b><span class="muted">{at == null ? count(sum) + ' in 30 days' : day(from + at * 864e5) + ': ' + count(data[at])}</span></figcaption>
      {sum ? <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${title}: ${sum} ${unit} in the last 30 days`} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(29, Math.round(((e.clientX - b.left) / b.width) * 29)))); }} onPointerLeave={() => setAt(null)}>
        <defs><linearGradient id="ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f9dff" stop-opacity=".45" /><stop offset="1" stop-color="#1f9dff" stop-opacity="0" /></linearGradient></defs>
        <path d={line + `L${W} ${H}L0 ${H}Z`} fill="url(#ar)" /><path d={line} class="ln" vector-effect="non-scaling-stroke" />{at != null && <line x1={x(at)} x2={x(at)} y1="0" y2={H} class="grid-l" vector-effect="non-scaling-stroke" />}
      </svg> : <p class="chart-0 muted">Nothing in the last 30 days yet.</p>}
      <div class="chart-x"><span>{day(from)}</span><span>Today</span></div></figure>
  );
}
export function StatsPage() {
  const S = useLoad(() => api.myStats(), []);
  if (S.error) return <ErrorBox error={S.error} retry={S.reload} />;
  if (!S.data) return <div class="stats-p"><PageHead title="Your statistics" /><Skeleton n={6} kind="card" /></div>;
  const { total: t, series: s, from, best } = S.data, reach = t.views ? Math.round(((t.likes + t.comments + t.shares) / t.views) * 100) + '%' : 'No views yet';
  return (
    <div class="stats-p"><PageHead title="Your statistics" /><p class="muted lead">Only you can see this page. Every number comes from real activity on Blue Cench.</p>
      <div class="stats-g">{[['Followers', t.followers], ['Following', t.following], ['Post views', t.views], ['Likes', t.likes], ['Comments', t.comments], ['Shares', t.shares], ['Story views', t.storyViews], ['Engagement', reach]].map(([l, n]) => <div class="stat-c" key={l}><b class={cx(typeof n === 'string' && n.length > 5 && 'txt')}>{typeof n === 'number' ? count(n) : n}</b><span>{l}</span></div>)}</div>
      <div class="two"><Area title="New followers" data={s.followers} from={from} unit="followers" /><Area title="Post views" data={s.views} from={from} unit="views" /><Area title="Profile visits" data={s.visits} from={from} unit="visits" /><Area title="Messages sent" data={s.messages} from={from} unit="messages" /></div>
      <section class="card"><h2>Best posts</h2>{best.length ? best.map((p) => <button type="button" key={p.id} class="best" onClick={() => openPost(p.id)}>{p.media ? <Img id={p.media.poster || p.media.id} alt="" /> : <span class="best-t"><I n="type" s={18} /></span>}<span>{p.caption || 'Photo'}</span><small class="muted">{count(p.views)} views, {count(p.likes)} likes, {count(p.comments)} comments, {count(p.shares)} shares</small></button>) : <p class="muted">Share a post and its results show up here.</p>}</section>
    </div>
  );
}
const ICON = { f10: 'users', f50: 'users', f100: 'star', chat: 'chat', creator: 'camera', biz: 'bag' };
export function Badge({ k, s = 26, on = true }) { return <span class={cx('medal', 'm-' + k, !on && 'off')} style={{ width: s * 1.9 + 'px', height: s * 1.9 + 'px' }}><I n={ICON[k]} s={s} /></span>; }
export const BADGE_NAME = { f10: 'First circle', f50: 'Growing voice', f100: 'Community 100', chat: 'Active member', creator: 'Content creator', biz: 'Verified business' };
export function RewardsPage() {
  const R = useLoad(() => api.rewards(), []);
  const claim = () => api.claimReward({ key: 'f100' }).then(() => { toast('Request sent to the founder'); R.reload(); }, (e) => toast(e.message, 'error'));
  if (R.error) return <ErrorBox error={R.error} retry={R.reload} />;
  return (
    <div class="rewards"><PageHead title="Achievements" /><p class="muted lead">Badges are worked out by the server from real activity and show on your profile. Followers only count towards the special reward when they are active accounts at least 3 days old.</p>
      {!R.data ? <Skeleton n={6} kind="card" /> : R.data.items.length ? <div class="medals">{R.data.items.map((b) => <article key={b.key} class={cx('rcard', b.done && 'done')}><Badge k={b.key} on={b.done} /><h2>{b.title}</h2><p class="muted">{b.text}</p><div class="meter"><i style={{ width: (b.now / b.goal) * 100 + '%' }} /></div><span class="small muted">{b.done ? 'Unlocked' : b.now + ' of ' + b.goal}</span>{b.key === 'f100' && b.done && (b.claim ? <p class="small">Reward request: {b.claim === 'waiting' ? 'waiting for the founder' : b.claim}</p> : <button type="button" class="btn primary" onClick={claim}>Ask for the special reward</button>)}</article>)}</div> : <Empty icon="award" title="No achievements" />}
    </div>
  );
}
