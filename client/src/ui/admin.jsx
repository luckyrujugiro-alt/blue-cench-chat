import { useState, useEffect } from 'preact/hooks';
import { api, saveMe } from '../api.js';
import { app, useLoad, useInfinite, useBus, toast, bus, open } from '../state.js';
import { cx, Img, Avatar, Mark, Verified, Spinner, Empty, UserRow, PageHead, Sentinel, ErrorBox, useDebounced } from './common.jsx';
import { confirmBox, actionSheet } from './overlays.jsx';
import { num3 } from './auth.jsx';
import { money } from './pro.jsx';
import { Health, AdNumbers } from './health.jsx';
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
const FROM = { lucky: 'You told them', friend: 'A friend', whatsapp: 'WhatsApp', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', school: 'School', search: 'Search', other: 'Another way' };
// The owner's goal. The number is always the real count of people who follow; only the goal can be chosen.
function Goal({ n }) {
  const [g, setG] = useState(app.me.prefs.goal || 150), [ed, setEd] = useState(false), [v, setV] = useState(g), pc = Math.min(100, (n / g) * 100);
  const save = async (e) => { e.preventDefault(); try { app.me = await api.setPrefs({ goal: v }); saveMe(); setG(app.me.prefs.goal); setEd(false); toast('Goal saved'); } catch (x) { toast(x.message, 'error'); } };
  return <section class="card goal"><div class="goal-t"><b>{n >= g ? 'You reached your goal!' : 'Your follower goal'}</b><span>{n.toLocaleString()} of {g.toLocaleString()} followers</span></div><div class="goal-b" role="progressbar" aria-label="Follower goal" aria-valuemin={0} aria-valuemax={g} aria-valuenow={Math.min(n, g)}><i style={{ width: (n ? Math.max(2, pc) : 0) + '%' }} /></div>
    {ed ? <form class="row st-code" onSubmit={save}><input class="fld" type="number" min="1" max="1000000000" value={v} onInput={(e) => setV(e.target.value)} aria-label="New goal" /><button type="submit" class="btn primary">Save goal</button></form> : <div class="row-btns"><button type="button" class="btn primary sm" onClick={() => open('invite')}>Invite people</button><button type="button" class="btn ghost sm" onClick={() => { setV(n >= g ? g * 2 : g); setEd(true); }}>Change goal</button><span class="muted small">{n >= g ? 'Choose the next one.' : (g - n).toLocaleString() + ' to go'}</span></div>}</section>;
}
function Overview({ go: to }) {
  const S = useLoad(() => api.adminStats(), []), P = useLoad(() => api.adminPeople(), []), all = () => { S.reload(); P.reload(); };
  useEffect(() => { const t = setInterval(all, 15000); return () => clearInterval(t); }, []); useBus('evt', (e) => e.t === 'newuser' && all());
  if (S.error && !S.data) return <ErrorBox error={S.error} retry={S.reload} />;
  if (!S.data || !P.data) return <Spinner />;
  const { stats: s, series, from, health: h2 } = S.data, p = P.data, up = h2.uptime > 86400 ? Math.floor(h2.uptime / 86400) + ' days' : h2.uptime > 3600 ? Math.floor(h2.uptime / 3600) + ' hours' : Math.max(1, Math.floor(h2.uptime / 60)) + ' min', most = Math.max(1, ...p.sources.map((x) => x.n)), Face = ({ u, sub }) => <a class="ad-f" href={'#/u/' + u.username}><span class="pos"><Avatar user={u} size={46} />{(u.online ?? true) && <i class="on-dot" />}</span><span class="urow-t"><b class="uname">{u.name}{u.verified && <Verified k={u.verified} />}</b><small>{sub}</small></span></a>;
  return (<>
    <div class="ad-top"><section class="ad-hero"><small>Accounts</small><b>{s.users.toLocaleString()}</b><p>{s.today ? '+' + s.today + ' today' : 'Nobody new yet today'}, {s.week} in 7 days</p><Mark size={150} flat /></section>
      <section class="ad-hero now"><small>Online now</small><b>{s.online.toLocaleString()}</b><p>{(s.users - s.online).toLocaleString()} offline, {s.active} in the last 24 hours</p><span class="ad-faces">{p.online.slice(0, 7).map((u) => <Avatar key={u.id} user={u} size={34} />)}</span></section>
      <section class="ad-hero gold"><small>Pro income, 30 days</small><b>{p.money.length ? money(p.money[0].month || 0, p.money[0].currency) : '0'}</b><p>{p.money.length ? p.money.map((m) => money(m.total, m.currency)).join(', ') + ' in total' : 'Open Pro to start earning'}</p><button type="button" class="btn ghost sm" onClick={() => to('Pro')}>{p.waiting ? plural(p.waiting, 'payment') + ' to check' : 'Pro settings'}</button></section></div>
    <Goal n={s.mine} />
    <div class="stats-g">{[['Blue ticks', p.ticks.blue], ['Golden ticks', p.ticks.gold], ['Pro accounts', p.ticks.pro], ['Messages', s.messages], ['Posts', s.posts], ['Stories', s.stories], ['Groups', s.groups], ['Calls', s.calls]].map(([l, n]) => <div class="stat-c" key={l}><b>{count(n)}</b><span>{l}</span></div>)}</div>
    <div class="two"><section class="rcard"><header><h2>Newest people</h2><button type="button" class="lnk-btn" onClick={() => to('Accounts')}>See all</button></header>{p.fresh.map((u) => <Face key={u.id} u={u} sub={num3(u.num) + ', ' + (timeAgo(u.joined) === 'now' ? 'just now' : timeAgo(u.joined)) + (u.source ? ', ' + FROM[u.source] : '')} />)}</section>
      <section class="rcard"><header><h2>How people found you</h2></header>{p.sources.length ? p.sources.map((x) => <div class="src" key={x.source}><span>{FROM[x.source]}</span><div class="meter"><i style={{ width: (x.n / most) * 100 + '%' }} /></div><b>{x.n}</b></div>) : <p class="muted">New accounts answer this when they sign up.</p>}<header class="ad-h2"><h2>Online now</h2></header><div class="ad-on">{p.online.map((u) => <Face key={u.id} u={u} sub={num3(u.num)} />)}</div></section></div>
    <Chart title="New accounts" data={series.users} from={from} /><Chart title="Messages" data={series.messages} from={from} /><Chart title="Posts" data={series.posts} from={from} />
    <section class="card set"><h2>System</h2><dl class="kv">{[['Running for', up], ['Memory in use', size(h2.memory)], ['Live connections', count(h2.connections)], ['Database', h2.database], ['Database size', size(s.dbsize)], ['Photos, videos and files', size(s.storage)], ['Redis', h2.redis ? 'Connected' : 'Not used'], ['Email', h2.mail ? 'Set up' : 'Not set up'], ['Call relay (TURN)', h2.turn ? 'Set up' : 'Not set up']].map(([k, v]) => <><dt>{k}</dt><dd>{v}</dd></>)}</dl></section>
  </>);
}
async function exportAll() { const { items } = await api.adminExport(), k = Object.keys(items[0] || {}), q = (v) => { v = String(v ?? ''); if (/^[=+@-]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }, csv = [k.join(','), ...items.map((x) => k.map((c) => q(['joined', 'seen'].includes(c) ? new Date(Number(x[c])).toISOString() : x[c])).join(','))].join('\r\n'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'blue-cench-accounts.csv'; a.click(); }
function Reports({ run }) {
  const R = useLoad(() => api.reports(), []), W = { post: 'Post', comment: 'Comment', user: 'Account', group: 'Group', message: 'Message', idea: 'Idea' };
  return (
    <section class="card set"><h2>Reports and ideas</h2>
      {!R.data ? <Spinner /> : !R.data.items.length ? <p class="muted">No open reports.</p> : R.data.items.map((r) => (
        <div class="rep" key={r.id}><div class="rep-t"><b>{W[r.kind]}</b><span>{r.preview || '(photo)'}</span><span class="muted">{r.kind !== 'idea' && 'Reason: ' + r.reason + '. '}{r.kind === 'idea' ? 'Sent' : 'Reported'} by @{r.by}, {timeAgo(r.at)}.</span>
          {r.kind === 'post' && <a class="lnk" href={'#/p/' + r.target}>Open the post</a>}{r.kind === 'user' && <a class="lnk" href={'#/u/' + r.preview.slice(1)}>Open the profile</a>}</div>
          <div class="row-btns"><button type="button" class="btn ghost sm" onClick={() => run(api.resolveReport({ id: r.id }), r.kind === 'idea' ? 'Marked as read' : 'Report closed').then(R.reload)}>{r.kind === 'idea' ? 'Mark as read' : 'Close report'}</button>{['post', 'comment', 'message'].includes(r.kind) && <button type="button" class="btn danger sm" onClick={() => run(api.resolveReport({ id: r.id, remove: true }), 'Removed').then(R.reload)}>Remove it</button>}</div></div>))}
    </section>
  );
}
function Accounts({ run, boss }) {
  const [q, setQ] = useState(''), [f, setF] = useState(''), dq = useDebounced(q.trim(), 250), L = useInfinite((cur) => api.adminUsers({ q: dq, filter: f, offset: cur || 0 }), [dq, f]);
  const act = (p, t) => run(p, t).then(L.reload);
  const menu = (u) => actionSheet([
    { label: 'Open profile', icon: 'user', onClick: () => { location.hash = '#/u/' + u.username; } },
    boss && u.verified !== 'gold' && { label: u.verified ? 'Take away the blue tick' : 'Give the blue tick', icon: 'check', onClick: () => act(api.adminVerify({ userId: u.id, on: !u.verified }), u.verified ? 'Tick removed' : 'Blue tick given') },
    boss && u.role !== 'founder' && { label: u.verified === 'gold' ? 'Take away the golden tick' : 'Give the golden tick', icon: 'crown', onClick: () => act(api.adminGold({ userId: u.id, on: u.verified !== 'gold' }), 'Done') },
    ...(boss && u.id !== app.me.id && !u.banned ? ['user', 'moderator', 'founder'].filter((r) => r !== u.role).map((r) => ({ label: { user: 'Make regular user', moderator: 'Make moderator', founder: 'Make founder' }[r], icon: 'shield', onClick: async () => { if (r === 'user' || (await confirmBox({ title: `Make @${u.username} a ${r}?`, text: r === 'founder' ? 'Founders can do everything, including deleting accounts.' : 'Moderators can handle reports and suspend accounts. Only the owner gives ticks.', ok: 'Confirm' }))) act(api.adminSetRole({ userId: u.id, role: r }), 'Role changed'); } })) : []),
    u.id !== app.me.id && u.role !== 'founder' && { label: u.banned ? 'Restore account' : 'Suspend account', icon: 'slash', danger: !u.banned, onClick: async () => { if (u.banned || (await confirmBox({ title: `Suspend @${u.username}?`, text: 'They are logged out everywhere and cannot log in until you restore the account.', ok: 'Suspend', danger: true }))) act(api.adminBan({ userId: u.id, on: !u.banned }), u.banned ? 'Account restored' : 'Account suspended'); } },
    boss && u.id !== app.me.id && u.role !== 'founder' && { label: 'Delete account', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: `Delete @${u.username}?`, text: 'The account and everything it posted is gone for good.', ok: 'Delete', danger: true })) act(api.adminRemove({ userId: u.id }), 'Account deleted'); } },
  ], '@' + u.username);
  return (
    <section class="card set"><div class="row-h"><h2>Accounts</h2>{boss && <button type="button" class="btn ghost sm" onClick={() => exportAll().catch((e) => toast(e.message, 'error'))}>Download the list</button>}</div>
      <input type="search" class="fld" placeholder="Search by name, username or Cench number" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search accounts" />
      <div class="seg-tabs">{[['', 'All'], ['online', 'Online'], ['tick', 'With a tick'], ['staff', 'Staff'], ['banned', 'Suspended']].map(([v, l]) => <button key={v} type="button" class={cx('tab', f === v && 'on')} onClick={() => setF(v)}>{l}</button>)}</div>
      {L.items.map((u) => <UserRow key={u.id} user={u} size={40} sub={[num3(u.num), u.online && 'online now', u.banned && 'Suspended', u.role !== 'user' && (u.role === 'founder' ? 'Founder' : 'Moderator'), plural(u.followers, 'follower'), 'joined ' + timeAgo(u.joined), u.source && FROM[u.source], u.reports > 0 && plural(u.reports, 'report')].filter(Boolean).join(', ')} right={<button type="button" class="btn ghost sm" onClick={() => menu(u)}>Manage</button>} />)}
      <Sentinel L={L} empty={<p class="muted pad">No accounts found.</p>} />
    </section>
  );
}
function Promotions({ run }) {
  const A = useLoad(() => api.adQueue(), []), say = (a, ok) => run(api.reviewAd({ id: a.id, ok }), ok ? 'Approved' : 'Not approved').then(A.reload);
  return <section class="card set"><h2>Promotions</h2><p class="muted">Check that the product is legal, honest and shown with its real picture. Promotions are free and always labelled.</p>{!A.data ? <Spinner /> : A.data.items.length ? A.data.items.map((a) => <div class="rep" key={a.id}><div class="promo-b"><Img id={a.media.poster || a.media.id} alt="" /><span><b>{a.title}</b><small>{a.price}. By @{a.owner.username}, {a.days} days{a.status === 'active' && ', running'}</small><small>{a.about}</small></span></div><div class="row-btns">{a.status === 'pending' && <button type="button" class="btn primary sm" onClick={() => say(a, true)}>Approve</button>}<button type="button" class="btn ghost sm" onClick={() => say(a, false)}>{a.status === 'pending' ? 'Do not approve' : 'Stop'}</button></div></div>) : <p class="muted">Nothing to check.</p>}</section>;
}
function Pro({ run }) {
  const P = useLoad(() => api.pro(), []), Q = useLoad(() => api.proQueue(), []), [f, setF] = useState(null); useBus('evt', (e) => e.t === 'newuser' && Q.reload());
  const v = f || (P.data && { on: P.data.on, price: P.data.price || '', currency: P.data.currency, how: P.data.how, save3: P.data.save3, save12: P.data.save12, trial: P.data.trial, phone: P.data.phone, payName: P.data.payName }); if (!v || !Q.data) return <Spinner />; const set = (k) => (e) => setF({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const say = async (r, ok) => { if (ok && !(await confirmBox({ title: 'Did ' + money(r.amount, r.currency) + ' arrive?', text: 'Check your own account first. Pro switches on for @' + (r.for || r.user.username) + ' for ' + plural(r.months, 'month') + '.', ok: 'Yes, it arrived' }))) return; run(api.settlePro({ id: r.id, ok }), ok ? 'Pro is on for @' + (r.for || r.user.username) : 'Declined').then(Q.reload); };
  return <><section class="card set"><h2>Payments to check</h2>{Q.data.items.length ? Q.data.items.map((r) => <UserRow key={r.id} user={r.user} sub={money(r.amount, r.currency) + ', ' + plural(r.months, 'month') + (r.for ? ', a gift for @' + r.for : '') + (r.note ? ', from ' + r.note : '') + ', number ' + r.num + ', ' + timeAgo(r.at)} right={r.status === 'waiting' ? <span class="row"><button type="button" class="btn primary sm" onClick={() => say(r, true)}>It arrived</button><button type="button" class="btn ghost sm" onClick={() => say(r, false)}>Decline</button></span> : <span class="chip">{r.status === 'paid' ? 'Paid' : 'Declined'}</span>} />) : <p class="muted">No requests yet.</p>}</section>
    <section class="card set"><h2>Sell Cench Pro</h2><p class="muted">People pay you directly, for example with mobile money. The app never touches the money and never asks for a PIN.</p><form class="form" onSubmit={(e) => { e.preventDefault(); run(api.setPro({ ...v, price: Number(v.price) }), 'Saved').then(() => { setF(null); P.reload(); }); }}><label class="switch-row"><span>Pro is open</span><input type="checkbox" class="switch" checked={v.on} onChange={set('on')} /></label><div class="two-f"><label><span class="lbl">Price for one month</span><input class="fld" type="number" min="0" step="any" value={v.price} onInput={set('price')} /></label><label><span class="lbl">Currency</span><input class="fld" maxLength={8} value={v.currency} onInput={set('currency')} /></label></div><div class="pl3"><label><span class="lbl">Discount, 3 months (%)</span><input class="fld" type="number" min="0" max="80" value={v.save3} onInput={set('save3')} /></label><label><span class="lbl">Discount, 1 year (%)</span><input class="fld" type="number" min="0" max="80" value={v.save12} onInput={set('save12')} /></label><label><span class="lbl">Free trial (days, 0 for none)</span><input class="fld" type="number" min="0" max="14" value={v.trial} onInput={set('trial')} /></label></div>{v.price > 0 && <p class="hint">People will see: 1 month {money(v.price, v.currency)}, 3 months {money(Math.round(v.price * 3 * (1 - v.save3 / 100)), v.currency)}, 1 year {money(Math.round(v.price * 12 * (1 - v.save12 / 100)), v.currency)}.</p>}<div class="two-f"><label><span class="lbl">Your mobile money number (MTN or Airtel)</span><input class="fld" inputMode="tel" maxLength={16} placeholder="078..." value={v.phone} onInput={set('phone')} /></label><label><span class="lbl">Name on that number</span><input class="fld" maxLength={60} value={v.payName} onInput={set('payName')} /></label></div><p class="hint">People press one button and their phone opens the right MTN or Airtel code with your number and the price. Everyone who opens the Pro page can see this number and name.</p><label class="lbl" for="pr-h">Another way to pay you (optional)</label><textarea id="pr-h" class="fld" rows={3} maxLength={400} placeholder="For example: bank transfer or cash" value={v.how} onInput={set('how')} /><button type="submit" class="btn primary">Save</button></form></section></>;
}
function Log() { const L = useInfinite((cur) => api.auditLog({ before: cur }), []); return <section class="card set"><h2>Audit log</h2><p class="muted">Everything founders and moderators do is written here.</p>{L.items.map((a) => <div class="log" key={a.id}><b>{a.action}</b> {a.target}<span class="muted">@{a.by_name}, {fullDate(a.at)}{a.detail && '. ' + a.detail}</span></div>)}<Sentinel L={L} empty={<p class="muted pad">Nothing yet.</p>} /></section>; }

export function AdminPage() {
  const boss = app.me.role === 'founder', [tab, setTab] = useState(boss ? 'Overview' : 'Reports');
  useEffect(() => { bus.emit('badges-refresh'); }, []);
  if (!app.me.admin) return <Empty icon="shield" title="Staff only" text="Your account does not have access to this page." />;
  const run = (p, ok) => p.then(() => toast(ok), (e) => toast(e.message, 'error'));
  return (
    <div class="admin"><PageHead title={boss ? 'Founder dashboard' : 'Moderation'} />
      <div class="seg-tabs" role="tablist">{(boss ? ['Overview', 'Accounts', 'Pro', 'Reports', 'Promotions', 'Server', 'Log'] : ['Reports', 'Accounts', 'Promotions']).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} class={cx('tab', tab === t && 'on')} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Overview' ? <Overview go={setTab} /> : tab === 'Reports' ? <Reports run={run} /> : tab === 'Accounts' ? <Accounts run={run} boss={boss} /> : tab === 'Server' ? <Health /> : tab === 'Promotions' ? <><AdNumbers boss={boss} /><Promotions run={run} /></> : tab === 'Pro' ? <Pro run={run} /> : <Log />}
    </div>
  );
}
