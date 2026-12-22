import { useState, useEffect } from 'preact/hooks';
import { api } from '../api.js';
import { app, useLoad, useInfinite, toast, bus } from '../state.js';
import { cx, Img, Spinner, Empty, UserRow, PageHead, Sentinel, ErrorBox, useDebounced } from './common.jsx';
import { confirmBox, actionSheet } from './overlays.jsx';
import { timeAgo, count, plural, fullDate } from '../lib/format.js';

const size = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : (n / 1e6).toFixed(1) + ' MB');
const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function Chart({ title, data, from }) {
  const top = Math.max(4, ...data), W = 600, H = 150, bw = W / data.length, [at, setAt] = useState(null);
  return (
    <figure class="chart"><figcaption><b>{title}</b><span class="muted">{at == null ? count(data.reduce((a, b) => a + b, 0)) + ' in 30 days' : day(from + at * 864e5) + ': ' + count(data[at])}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title + ', last 30 days, ' + data.reduce((a, b) => a + b, 0) + ' in total'} onPointerLeave={() => setAt(null)}>
        {[0.5, 1].map((k) => <line key={k} x1="0" x2={W} y1={H - k * (H - 8)} y2={H - k * (H - 8)} class="grid-l" />)}
        {data.map((v, i) => <g key={i} onPointerEnter={() => setAt(i)}><rect x={i * bw} y="0" width={bw} height={H} fill="transparent" /><rect class={cx('bar', at === i && 'on')} x={i * bw + 2} width={bw - 4} y={H - Math.max(v ? 3 : 1, (v / top) * (H - 8))} height={Math.max(v ? 3 : 1, (v / top) * (H - 8))} rx="3" /></g>)}
      </svg><div class="chart-x"><span>{day(from)}</span><span>Highest day: {count(Math.max(...data))}</span><span>Today</span></div></figure>
  );
}
function Overview() {
  const S = useLoad(() => api.adminStats(), []);
  useEffect(() => { const t = setInterval(S.reload, 30000); return () => clearInterval(t); }, []);
  if (S.error && !S.data) return <ErrorBox error={S.error} retry={S.reload} />;
  if (!S.data) return <Spinner />;
  const { stats: s, series, from, health: h2 } = S.data, up = h2.uptime > 86400 ? Math.floor(h2.uptime / 86400) + ' days' : h2.uptime > 3600 ? Math.floor(h2.uptime / 3600) + ' hours' : Math.max(1, Math.floor(h2.uptime / 60)) + ' min';
  return (<>
    <div class="stats-g">{[['Accounts', s.users], ['Online now', s.online], ['Active in 24 hours', s.active], ['New today', s.today], ['New in 7 days', s.week], ['New in 30 days', s.month], ['Messages', s.messages], ['Groups', s.groups], ['Posts', s.posts], ['Stories', s.stories], ['Calls', s.calls], ['Calls answered', s.calls ? Math.round((s.answered / s.calls) * 100) + '%' : 'None yet']].map(([l, n]) => <div class="stat-c" key={l}><b>{typeof n === 'number' ? count(n) : n}</b><span>{l}</span></div>)}</div>
    <Chart title="New accounts" data={series.users} from={from} /><Chart title="Messages" data={series.messages} from={from} /><Chart title="Posts" data={series.posts} from={from} />
    <section class="card set"><h2>System</h2><dl class="kv">{[['Running for', up], ['Memory in use', size(h2.memory)], ['Live connections', count(h2.connections)], ['Database', h2.database], ['Database size', size(s.dbsize)], ['Photos, videos and files', size(s.storage)], ['Redis', h2.redis ? 'Connected' : 'Not used'], ['Email', h2.mail ? 'Set up' : 'Not set up'], ['Call relay (TURN)', h2.turn ? 'Set up' : 'Not set up']].map(([k, v]) => <><dt>{k}</dt><dd>{v}</dd></>)}</dl></section>
  </>);
}
function Reports({ run }) {
  const R = useLoad(() => api.reports(), []), W = { post: 'Post', comment: 'Comment', user: 'Account', group: 'Group', message: 'Message' };
  return (
    <section class="card set"><h2>Reports</h2>
      {!R.data ? <Spinner /> : !R.data.items.length ? <p class="muted">No open reports.</p> : R.data.items.map((r) => (
        <div class="rep" key={r.id}><div class="rep-t"><b>{W[r.kind]}</b><span>{r.preview || '(photo)'}</span><span class="muted">Reason: {r.reason}. Reported by @{r.by}, {timeAgo(r.at)}.</span>
          {r.kind === 'post' && <a class="lnk" href={'#/p/' + r.target}>Open the post</a>}{r.kind === 'user' && <a class="lnk" href={'#/u/' + r.preview.slice(1)}>Open the profile</a>}</div>
          <div class="row-btns"><button type="button" class="btn ghost sm" onClick={() => run(api.resolveReport({ id: r.id }), 'Report closed').then(R.reload)}>Close report</button>{['post', 'comment', 'message'].includes(r.kind) && <button type="button" class="btn danger sm" onClick={() => run(api.resolveReport({ id: r.id, remove: true }), 'Removed').then(R.reload)}>Remove it</button>}</div></div>))}
    </section>
  );
}
function Accounts({ run, boss }) {
  const [q, setQ] = useState(''), [f, setF] = useState(''), dq = useDebounced(q.trim(), 250), L = useInfinite((cur) => api.adminUsers({ q: dq, filter: f, offset: cur || 0 }), [dq, f]);
  const act = (p, t) => run(p, t).then(L.reload);
  const menu = (u) => actionSheet([
    { label: 'Open profile', icon: 'user', onClick: () => { location.hash = '#/u/' + u.username; } },
    { label: u.verified ? 'Remove verified badge' : 'Give verified badge', icon: 'check', onClick: () => act(api.adminVerify({ userId: u.id, on: !u.verified }), 'Done') },
    ...(boss && u.id !== app.me.id && !u.banned ? ['user', 'moderator', 'founder'].filter((r) => r !== u.role).map((r) => ({ label: { user: 'Make regular user', moderator: 'Make moderator', founder: 'Make founder' }[r], icon: 'shield', onClick: async () => { if (r === 'user' || (await confirmBox({ title: `Make @${u.username} a ${r}?`, text: r === 'founder' ? 'Founders can do everything, including deleting accounts.' : 'Moderators can handle reports, verify and suspend accounts.', ok: 'Confirm' }))) act(api.adminSetRole({ userId: u.id, role: r }), 'Role changed'); } })) : []),
    u.id !== app.me.id && u.role !== 'founder' && { label: u.banned ? 'Restore account' : 'Suspend account', icon: 'slash', danger: !u.banned, onClick: async () => { if (u.banned || (await confirmBox({ title: `Suspend @${u.username}?`, text: 'They are logged out everywhere and cannot log in until you restore the account.', ok: 'Suspend', danger: true }))) act(api.adminBan({ userId: u.id, on: !u.banned }), u.banned ? 'Account restored' : 'Account suspended'); } },
    boss && u.id !== app.me.id && u.role !== 'founder' && { label: 'Delete account', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: `Delete @${u.username}?`, text: 'The account and everything it posted is gone for good.', ok: 'Delete', danger: true })) act(api.adminRemove({ userId: u.id }), 'Account deleted'); } },
  ], '@' + u.username);
  return (
    <section class="card set"><h2>Accounts</h2>
      <input type="search" class="fld" placeholder="Search accounts" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search accounts" />
      <div class="seg-tabs">{[['', 'All'], ['staff', 'Staff'], ['banned', 'Suspended']].map(([v, l]) => <button key={v} type="button" class={cx('tab', f === v && 'on')} onClick={() => setF(v)}>{l}</button>)}</div>
      {L.items.map((u) => <UserRow key={u.id} user={u} size={40} sub={[u.banned && 'Suspended', u.role !== 'user' && (u.role === 'founder' ? 'Founder' : 'Moderator'), plural(u.followers, 'follower'), 'joined ' + timeAgo(u.joined), u.reports > 0 && plural(u.reports, 'report')].filter(Boolean).join(', ')} right={<button type="button" class="btn ghost sm" onClick={() => menu(u)}>Manage</button>} />)}
      <Sentinel L={L} empty={<p class="muted pad">No accounts found.</p>} />
    </section>
  );
}
function Promotions({ run }) {
  const A = useLoad(() => api.adQueue(), []), say = (a, ok) => run(api.reviewAd({ id: a.id, ok }), ok ? 'Approved' : 'Not approved').then(A.reload);
  return <section class="card set"><h2>Promotions</h2><p class="muted">Check that the product is legal, honest and shown with its real picture. Promotions are free and always labelled.</p>{!A.data ? <Spinner /> : A.data.items.length ? A.data.items.map((a) => <div class="rep" key={a.id}><div class="promo-b"><Img id={a.media.poster || a.media.id} alt="" /><span><b>{a.title}</b><small>{a.price}. By @{a.owner.username}, {a.days} days{a.status === 'active' && ', running'}</small><small>{a.about}</small></span></div><div class="row-btns">{a.status === 'pending' && <button type="button" class="btn primary sm" onClick={() => say(a, true)}>Approve</button>}<button type="button" class="btn ghost sm" onClick={() => say(a, false)}>{a.status === 'pending' ? 'Do not approve' : 'Stop'}</button></div></div>) : <p class="muted">Nothing to check.</p>}</section>;
}
function Claims({ run }) {
  const C = useLoad(() => api.claims(), []), say = (c, ok) => run(api.settleClaim({ userId: c.user.id, key: c.key, ok }), 'Answer sent').then(C.reload);
  return <section class="card set"><h2>Reward requests</h2><p class="muted">People who reached 100 genuine followers. You decide what the special reward is and hand it over yourself.</p>{!C.data ? <Spinner /> : C.data.items.length ? C.data.items.map((c) => <UserRow key={c.user.id} user={c.user} sub={plural(c.followers, 'follower') + ', ' + c.claim} right={c.claim === 'waiting' && <span class="row"><button type="button" class="btn primary sm" onClick={() => say(c, true)}>Approve</button> <button type="button" class="btn ghost sm" onClick={() => say(c, false)}>Decline</button></span>} />) : <p class="muted">No requests yet.</p>}</section>;
}
function Announcer({ run }) {
  const [f, setF] = useState({ title: '', body: '', days: 7 });
  return <section class="card set"><h2>Announcement</h2><p class="muted">Shows at the top for everyone until they close it.</p><form class="form" onSubmit={(e) => { e.preventDefault(); run(api.announce(f), 'Announcement sent').then(() => setF({ title: '', body: '', days: 7 })); }}><label class="lbl" for="an-t">Title</label><input id="an-t" class="fld" maxLength={80} value={f.title} onInput={(e) => setF({ ...f, title: e.target.value })} /><label class="lbl" for="an-b">Message</label><textarea id="an-b" class="fld" rows={4} maxLength={1000} value={f.body} onInput={(e) => setF({ ...f, body: e.target.value })} /><label class="lbl" for="an-d">Show for</label><select id="an-d" class="fld sel" value={f.days} onChange={(e) => setF({ ...f, days: +e.target.value })}>{[1, 3, 7, 30].map((d) => <option key={d} value={d}>{plural(d, 'day')}</option>)}</select><button type="submit" class="btn primary" disabled={!f.title.trim() || !f.body.trim()}>Send to everyone</button></form></section>;
}
function Log() { const L = useInfinite((cur) => api.auditLog({ before: cur }), []); return <section class="card set"><h2>Audit log</h2><p class="muted">Everything founders and moderators do is written here.</p>{L.items.map((a) => <div class="log" key={a.id}><b>{a.action}</b> {a.target}<span class="muted">@{a.by_name}, {fullDate(a.at)}{a.detail && '. ' + a.detail}</span></div>)}<Sentinel L={L} empty={<p class="muted pad">Nothing yet.</p>} /></section>; }

export function AdminPage() {
  const boss = app.me.role === 'founder', [tab, setTab] = useState(boss ? 'Overview' : 'Reports');
  useEffect(() => { bus.emit('badges-refresh'); }, []);
  if (!app.me.admin) return <Empty icon="shield" title="Staff only" text="Your account does not have access to this page." />;
  const run = (p, ok) => p.then(() => toast(ok), (e) => toast(e.message, 'error'));
  return (
    <div class="admin"><PageHead title={boss ? 'Founder dashboard' : 'Moderation'} />
      <div class="seg-tabs" role="tablist">{(boss ? ['Overview', 'Reports', 'Accounts', 'Promotions', 'Rewards', 'Announce', 'Log'] : ['Reports', 'Accounts', 'Promotions']).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} class={cx('tab', tab === t && 'on')} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Overview' ? <Overview /> : tab === 'Reports' ? <Reports run={run} /> : tab === 'Accounts' ? <Accounts run={run} boss={boss} /> : tab === 'Promotions' ? <Promotions run={run} /> : tab === 'Rewards' ? <Claims run={run} /> : tab === 'Announce' ? <Announcer run={run} /> : <Log />}
    </div>
  );
}
