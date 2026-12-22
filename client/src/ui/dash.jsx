import { useState, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, kv } from '../api.js';
import { app, useBus, useLoad, openOverlay, openers, open, toast, go } from '../state.js';
import { cx, Avatar, Verified, Skeleton } from './common.jsx';
import { Dialog } from './overlays.jsx';
import { Suggestions } from './feed.jsx';
import { timeAgo, plural } from '../lib/format.js';
import { mediaProblem } from './voice.jsx';
import { plain } from '../lib/rich.jsx';

const Card = ({ title, to, more = 'See all', children }) => <section class="rcard"><header><h2>{title}</h2>{to && <a class="lnk" href={to}>{more}</a>}</header>{children}</section>;

// ---------- the top of Home ----------
const hello = () => { const t = new Date().getHours(); return t < 5 ? 'Good night' : t < 12 ? 'Good morning' : t < 18 ? 'Good afternoon' : 'Good evening'; };
export function Quick() {
  const b = app.badges, n = b.messages, line = n ? 'You have ' + plural(n, 'unread chat') + '.' : b.notifs + b.requests ? 'You have ' + plural(b.notifs + b.requests, 'new notification') + '.' : 'You are all caught up.';
  return (
    <section class="quick">
      <div class="quick-t"><h1>{hello()}, {app.me.name.split(' ')[0]}</h1><p>{line}</p></div>
      <div class="quick-b">
        {[['edit', 'New chat', () => open('newMessage')], ['phone', 'Call', () => open('pickCall')], ['bt', 'Nearby', () => go('#/nearby')], ['camera', 'Story', () => open('storyComposer')], ['image', 'Post', () => open('composer')]].map(([i, l, f]) => <button key={l} type="button" onClick={f}><span><I n={i} s={21} /></span>{l}</button>)}
      </div>
    </section>
  );
}
export function Start() { // real progress, taken from the account itself
  const [hide, setHide] = useState(() => { try { return localStorage.getItem('bc.start') === '1'; } catch { return false; } }), [, t] = useState(0), C = useLoad(() => api.convs(), []);
  useBus('me', () => t((x) => x + 1)); useBus('rel', () => t((x) => x + 1)); useBus('route', () => location.hash.length < 3 && C.reload());
  if (hide || !C.data) return null;
  const me = app.me, steps = [[!!me.avatar, 'Add a profile photo', () => go('#/settings')], [me.following > 0 || C.data.items.some((c) => c.kind === 'dm'), 'Find a friend', () => go('#/explore')], [C.data.items.some((c) => c.mine), 'Send your first message', () => open('newMessage')], [C.data.items.some((c) => c.kind === 'group'), 'Create a group', () => open('newGroup')], [me.posts > 0, 'Share a post', () => open('composer')]], done = steps.filter((s) => s[0]).length;
  if (done === steps.length) return null;
  return <section class="rcard start"><header><h2>Get started</h2><span class="muted">{done} of {steps.length}</span><button type="button" class="ibtn sm" aria-label="Hide" onClick={() => { setHide(true); try { localStorage.setItem('bc.start', '1'); } catch {} }}><I n="x" s={16} /></button></header><div class="meter"><i style={{ width: (done / steps.length) * 100 + '%' }} /></div><ul>{steps.map(([ok, l, f]) => <li key={l} class={cx(ok && 'ok')}><button type="button" disabled={ok} onClick={f}><i>{ok && <I n="check" s={13} sw={3} />}</i>{l}</button></li>)}</ul></section>;
}

// ---------- the right side ----------
export function Rail() {
  const [cs, setCs] = useState(null), T = useLoad(() => api.trending(), []), W = useLoad(() => api.rewards(), []);
  const load = () => api.convs().then((r) => setCs(r.items), () => kv.get('convs').then((x) => setCs(x || [])));
  useEffect(() => { load(); }, []); useBus('evt', (e) => ['msg', 'conv', 'badges'].includes(e.t) && load()); useBus('hello', load);
  const next = W.data?.items.filter((x) => !x.done).sort((a, b) => b.now / b.goal - a.now / a.goal)[0];
  return (
    <aside class="rail" aria-label="Your activity">
      <Card title="Recent chats" to="#/messages">
        {!cs ? <Skeleton n={3} /> : cs.filter((c) => !c.archived).slice(0, 4).map((c) => { const u = c.kind === 'group' ? { name: c.title, username: c.title, avatar: c.photo } : c.user; return <a key={c.id} class={cx('conv', c.unread > 0 && 'unread')} href={'#/messages/' + c.id}><span class="pos"><Avatar user={u} size={42} />{c.user?.online && <i class="on-dot" />}</span><span class="conv-t"><b>{u.name}</b><span class="conv-p">{plain(c.preview)}</span></span><span class="conv-r"><time>{timeAgo(c.lastAt)}</time>{c.unread > 0 && <i class="num">{c.unread}</i>}</span></a>; })}
        {cs && !cs.length && <p class="muted">Your chats show up here.</p>}
      </Card>
      {T.data?.tags.length > 0 && <Card title="Trending">{T.data.tags.map((t) => <a key={t.tag} class="trend" href={'#/tag/' + encodeURIComponent(t.tag)}><b>#{t.tag}</b><span class="muted">{plural(t.count, 'post')}</span></a>)}</Card>}
      <Suggestions limit={4} title="People to follow" card />
      {next && <Card title="Next achievement" to="#/rewards"><b>{next.title}</b><p class="muted small">{next.text}</p><div class="meter"><i style={{ width: (next.now / next.goal) * 100 + '%' }} /></div><span class="muted small">{next.now} of {next.goal}</span></Card>}
    </aside>
  );
}
export function Announce() {
  const A = useLoad(() => api.announcements(), []); useBus('evt', (e) => e.t === 'announce' && A.reload());
  const a = A.data?.items[0]; if (!a) return null;
  return <div class="ann" role="status"><I n="horn" s={20} /><div><b>{a.title}</b><p>{a.body}</p></div><button type="button" class="ibtn sm" aria-label="Close announcement" onClick={() => api.seenAnnouncements().then(A.reload, () => {})}><I n="x" s={16} /></button></div>;
}
openers.pickCall = () => openOverlay(({ close }) => {
  const F = useLoad(async () => { const [c, f] = await Promise.all([api.convs(), api.following({ userId: app.me.id })]), seen = new Set(); return [...c.items.filter((x) => x.kind === 'dm' && x.user?.id).map((x) => x.user), ...f.items].filter((u) => !seen.has(u.id) && seen.add(u.id)); }, []);
  const call = (u, kind) => { close(); open('callUser', { user: u, kind }); };
  return <Dialog title="Call someone" close={close}>{!F.data ? <Skeleton /> : F.data.length ? F.data.map((u) => <div class="urow" key={u.id}><Avatar user={u} size={44} /><span class="urow-t"><b class="uname">{u.name}{u.verified && <Verified />}</b><span class="muted">@{u.username}</span></span><span class="end row"><button type="button" class="ibtn" onClick={() => call(u, 'audio')} aria-label={'Call ' + u.name}><I n="phone" s={20} /></button><button type="button" class="ibtn" onClick={() => call(u, 'video')} aria-label={'Video call ' + u.name}><I n="video" s={20} /></button></span></div>) : <p class="muted pad">Follow someone or start a chat first, then call them from here.</p>}</Dialog>;
}, { label: 'Call someone' });

// ---------- permissions: asked for in one clear place, only when the person taps Allow ----------
const native = () => window.bcNative;
export const PERMS = [
  ['camera', 'video', 'Camera', 'Video calls, photos and stories'], ['microphone', 'mic', 'Microphone', 'Calls and voice notes'], ['notifications', 'bell', 'Notifications', 'Calls and messages while you do something else'], ['geolocation', 'pin', 'Location', 'Only when you choose to send your location'], ['bluetooth', 'bt', 'Bluetooth and nearby devices', 'Offline chat without internet'],
];
async function look(k) {
  if (k === 'bluetooth') return native() ? (await native().call('perms')).bluetooth : 'app';
  if (k === 'notifications' && native()?.platform === 'ios') return (await native().call('perms')).notifications;
  if (!window.isSecureContext) return 'insecure';
  if (k === 'notifications') return !window.Notification ? 'none' : Notification.permission === 'default' ? 'prompt' : Notification.permission;
  try { return (await navigator.permissions.query({ name: k })).state; } catch { return 'prompt'; }
}
async function ask(k) {
  if (k === 'bluetooth') { await native().call('ask', { what: 'bluetooth' }); return; }
  if (k === 'camera' || k === 'microphone') { try { const s = await navigator.mediaDevices.getUserMedia(k === 'camera' ? { video: true } : { audio: true }); s.getTracks().forEach((t) => t.stop()); } catch (e) { throw new Error(mediaProblem(e, k)); } }
  if (k === 'notifications') { if (['android', 'ios'].includes(native()?.platform)) await native().call('ask', { what: 'notifications' }); else if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications stay off. You can change this in the browser settings for this site.'); }
  if (k === 'geolocation') await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, (e) => (e.code === 1 ? no(new Error('Location stays off. You can change this in the browser settings for this site.')) : ok()), { timeout: 8000 }));
}
export function PermList() {
  const [st, setSt] = useState({}), [busy, setBusy] = useState('');
  const load = async () => { const o = {}; for (const [k] of PERMS) o[k] = await look(k); setSt(o); };
  useEffect(() => { load(); }, []);
  const allow = async (k) => { setBusy(k); try { await ask(k); } catch (e) { toast(e.message, 'error'); } await load(); setBusy(''); };
  return (<>
    {!window.isSecureContext && <p class="notice">The browser blocks the camera and microphone on this address. Open Blue Cench with an address that starts with https://, or use the app.</p>}
    <ul class="perms">{PERMS.map(([k, ic, l, why]) => { const s = st[k]; return <li key={k}><span class="perm-i"><I n={ic} s={20} /></span><span><b>{k === 'bluetooth' && native()?.platform === 'ios' ? 'Devices nearby' : l}</b><small class="muted">{k === 'bluetooth' && s === 'app' ? 'Needs the Blue Cench app. Browsers do not allow it.' : why}</small></span>{s === 'granted' ? <em class="ok"><I n="check" s={16} sw={3} /> On</em> : s === 'denied' ? <em>Blocked</em> : s === 'app' || s === 'none' || s === 'insecure' ? <em>Not here</em> : <button type="button" class="btn ghost sm" disabled={!!busy} onClick={() => allow(k)}>Allow</button>}</li>; })}</ul>
    {Object.values(st).includes('denied') && <p class="hint">Blocked means you said no earlier. Turn it on in the settings of your browser or phone, under this site or app.</p>}
  </>);
}
openers.permissions = () => openOverlay(({ close }) => <Dialog title="Allow what you want to use" close={close} footer={<button type="button" class="btn primary block" onClick={() => close()}>Continue</button>}><p class="muted">Blue Cench asks for each of these once. You can skip any of them and turn them on later in Settings.</p><PermList /></Dialog>, { label: 'Permissions' });
export function askOnce() {
  try { if (localStorage.getItem('bc.perms')) return; } catch { return; }
  const t = setInterval(() => { if (!app.me) return clearInterval(t); if (document.querySelector('.ovl')) return; clearInterval(t); try { localStorage.setItem('bc.perms', '1'); } catch {} openers.permissions(); }, 700);
}
