// The founder's view of the server: is everything set up, what broke, and a full backup.
import { useState, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, useLoad, toast, openOverlay } from '../state.js';
import { cx, Spinner, ErrorBox } from './common.jsx';
import { Dialog } from './overlays.jsx';
import { timeAgo, plural } from '../lib/format.js';
const gb = (n) => (n / 1e9).toFixed(1) + ' GB';
const backup = () => openOverlay(({ close }) => {
  const [pw, setPw] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setBusy(true); try { const r = await api.backupTicket({ password: pw }), a = document.createElement('a'); a.href = '/backup?ticket=' + encodeURIComponent(r.ticket); a.download = ''; document.body.append(a); a.click(); a.remove(); close(); toast('The backup is on its way to your Downloads'); } catch (x) { toast(x.message, 'error'); setBusy(false); } };
  return <Dialog title="Download a full backup" close={close}><form class="form" onSubmit={go}><p class="muted">One file with every account, chat, post and photo. It is locked with your password, so keep both. Use it to move Blue Cench to another server.</p><label class="lbl" for="bk-p">Your password</label><input id="bk-p" class="fld" type="password" autocomplete="current-password" value={pw} onInput={(e) => setPw(e.target.value)} data-autofocus /><button type="submit" class="btn primary" disabled={busy || !pw}>{busy ? 'Preparing' : 'Download backup'}</button></form></Dialog>;
}, { label: 'Download a full backup' });
const since = (s) => (s < 3600 ? Math.max(1, Math.floor(s / 60)) + ' min' : s < 172800 ? Math.floor(s / 3600) + ' hours' : Math.floor(s / 86400) + ' days');
// The server drawn as it really is: people come in, the app answers, the database remembers, the relay carries calls.
function Live({ d }) {
  const [l, setL] = useState(null), [lost, setLost] = useState(false), [past, setPast] = useState([]);
  useEffect(() => { let dead = false, t; const go = async () => { if (!document.hidden) try { const r = await api.adminLive(); if (dead) return; setL(r); setLost(false); setPast((p) => [...p, r.perMinute].slice(-40)); } catch { if (!dead) setLost(true); } if (!dead) t = setTimeout(go, 4000); }; go(); return () => { dead = true; clearTimeout(t); }; }, []);
  const top = Math.max(4, ...past), pts = past.map((v, i) => `${(i / 39) * 300},${58 - (v / top) * 52}`), n = (k) => (l ? l[k].toLocaleString() : '0');
  const part = (icon, name, big, small, ok = true) => <div class={cx('srv-p', !ok && 'no')}><span><I n={icon} s={24} /></span><b>{name}</b><strong>{big}</strong><small>{small}</small></div>;
  return <section class="card srv"><div class="srv-h"><i class={cx('srv-dot', lost && 'bad')} /><div><h2>{lost ? 'The server does not answer' : d.online ? 'Blue Cench is online' : 'Running on this computer'}</h2><p>{d.online ? d.address.replace('https://', '') : 'Only people near you or with your invite link can join.'}{l && ', running for ' + since(l.up)}</p></div></div>
    <div class={cx('srv-f', lost && 'stop')}>{part('users', 'People', n('devices'), l?.devices === 1 ? 'device connected' : 'devices connected')}<i class="srv-l" />{part('bolt', 'App', l ? Math.round(l.memory / 1e6) + ' MB' : '', 'memory in use')}<i class="srv-l" />{part('file', 'Database', l ? l.db + ' ms' : '', l?.database === 'PostgreSQL server' ? 'PostgreSQL answers' : 'built in, answers')}<i class="srv-l" />{part('phone', 'Call relay', d.relay ? 'On' : 'Off', d.relay ? n('calls') + (l?.calls === 1 ? ' call now' : ' calls now') : 'calls may fail far away', d.relay)}</div>
    <div class="srv-g"><span><b>{n('perMinute')}</b> messages in the last minute</span><svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">{pts.length > 1 && <><polygon points={`0,60 ${pts.join(' ')} ${((past.length - 1) / 39) * 300},60`} /><polyline points={pts.join(' ')} /></>}</svg></div></section>;
}
// Asks the relay for a real address, the same way a call does. Only a working relay gives one.
async function tryRelay() {
  const { iceServers } = await api.ice(), pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: 'relay' }), t = performance.now();
  try {
    return await new Promise((ok, no) => {
      const stop = setTimeout(() => no(new Error('The relay did not answer in 12 seconds.')), 12000);
      pc.onicecandidate = (e) => { if (e.candidate && / typ relay /.test(e.candidate.candidate)) { clearTimeout(stop); ok(Math.round(performance.now() - t)); } else if (!e.candidate) { clearTimeout(stop); no(new Error('The relay refused. Check the app name and the key.')); } };
      pc.createDataChannel('x'); pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(no);
    });
  } finally { pc.close(); }
}
function Tests({ d, done }) {
  const [to, setTo] = useState(app.me.email || ''), [s, setS] = useState({});
  const go = async (k, f) => { setS((o) => ({ ...o, [k]: { wait: true } })); try { const m = await f(); setS((o) => ({ ...o, [k]: { ok: true, m } })); } catch (e) { setS((o) => ({ ...o, [k]: { m: e.message } })); } done(); };
  const say = (k) => s[k] && !s[k].wait && <p class={cx('tst', s[k].ok && 'ok')} role="status"><I n={s[k].ok ? 'check' : 'info'} s={16} /> {s[k].m}</p>;
  return <section class="card set"><h2>Try it now</h2>
    <div class="tst-r"><span><b>Call relay</b><small>Checks that far-away calls have a way through.</small></span><button type="button" class="btn ghost" disabled={!d.relay || s.relay?.wait} onClick={() => go('relay', async () => 'The relay works. It answered in ' + (await tryRelay()) + ' ms.')}>{s.relay?.wait ? 'Testing' : 'Test the relay'}</button></div>{say('relay')}
    <form class="tst-r" onSubmit={(e) => { e.preventDefault(); go('mail', async () => 'Sent to ' + (await api.testMail({ to })).to + '. Look in the inbox, and in Spam.'); }}><label><b>Email</b><input class="fld" type="email" placeholder="you@example.com" aria-label="Send a test email to" value={to} onInput={(e) => setTo(e.target.value)} /></label><button type="submit" class="btn ghost" disabled={!d.email || s.mail?.wait}>{s.mail?.wait ? 'Sending' : 'Send a test email'}</button></form>{say('mail')}</section>;
}
export function Health() {
  const H = useLoad(() => api.adminHealth(), []), d = H.data; if (H.error) return <ErrorBox error={H.error} retry={H.reload} />; if (!d) return <Spinner />;
  const row = (ok, l, yes, no) => <div class="hl" key={l}><i class={cx(ok && 'ok')}><I n={ok ? 'check' : 'info'} s={16} sw={2.6} /></i><span><b>{l}</b><small>{ok ? yes : no}</small></span></div>;
  return <><Live d={d} /><section class="card set"><h2>Checklist</h2>
    {row(d.online, 'Online address', d.address, 'Runs on this computer only. People far away cannot reach it when the computer is off.')}
    {row(d.relay, 'Calls between different networks', 'A call relay is set up. Test it below.', 'No relay. Calls between some mobile networks will not connect.')}
    {row(d.email, 'Email', 'Set up. Send yourself a test below.', 'Not set up. People reset passwords with their recovery codes.')}
    {row(d.contact, 'Contact address', 'Shown on the Contact page.', 'Missing. The Contact and Privacy pages need it.')}
    {d.disk && row(d.disk.free > d.disk.all * 0.1, 'Disk space', gb(d.disk.free) + ' free of ' + gb(d.disk.all), 'Almost full: ' + gb(d.disk.free) + ' free of ' + gb(d.disk.all))}
    {row(d.load < 0.9, 'Processor', Math.round(d.load * 100) + '% busy', 'Very busy: ' + Math.round(d.load * 100) + '%')}</section>
    <Tests d={d} done={H.reload} />
    <section class="card set"><h2>Backup</h2><p class="muted">Keep a copy on your own computer too, not only on the server.</p><button type="button" class="btn primary" onClick={backup}><I n="download" s={18} /> Download a full backup</button></section>
    <section class="card set"><div class="row-h"><h2>Problems</h2>{d.problems.length > 0 && <button type="button" class="btn ghost sm" onClick={() => api.clearProblems().then(H.reload, (e) => toast(e.message, 'error'))}>Clear the list</button>}</div>{!d.problems.length ? <p class="muted">Nothing went wrong in the last 30 days.</p> : d.problems.map((p) => <details class="prb" key={p.id}><summary><b>{p.message}</b><small class="muted">{p.side === 'app' ? 'In the app' : 'On the server'}, {plural(p.n, 'time')}, last {timeAgo(p.last)}</small></summary><pre>{p.detail}</pre></details>)}</section></>;
}
export function AdNumbers({ boss }) {
  const S = useLoad(() => api.adStats(), []), s = S.data; if (!s) return null;
  return <section class="card set"><h2>Results, last 30 days</h2><div class="cst-t"><span><b>{s.views}</b>views</span><span><b>{s.clicks}</b>clicks</span><span><b>{s.views ? ((s.clicks / s.views) * 100).toFixed(1) : 0}%</b>clicked</span></div>{s.items.length > 0 && <table class="adt"><thead><tr><th>Promotion</th><th>Views</th><th>Clicks</th></tr></thead><tbody>{s.items.map((a) => <tr key={a.id}><td>{a.title}</td><td>{a.views}</td><td>{a.clicks}</td></tr>)}</tbody></table>}
    {boss && <label class="switch-row"><span>Show promotions in Home<small class="muted">Never shown inside private chats.</small></span><input type="checkbox" class="switch" checked={s.on} onChange={(e) => api.setAds({ on: e.target.checked }).then(S.reload, (x) => toast(x.message, 'error'))} /></label>}</section>;
}
