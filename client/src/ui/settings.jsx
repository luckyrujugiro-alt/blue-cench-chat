import { Legal } from './common.jsx';
import { useState, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, uploadImage, doLogout, forget, saveMe } from '../api.js';
import { app, bus, useBus, useLoad, toast, openOverlay, openers, getThemePref, setThemePref, pref, setPref, open } from '../state.js';
import { BGS } from './storyart.jsx';
import { EmojiPicker } from './emoji.jsx';
import { hasLock } from './lock.jsx';
import { cx, Img, Avatar, UserRow, Spinner, PageHead } from './common.jsx';
import { Dialog, confirmBox } from './overlays.jsx';
import { cropSquare } from '../lib/image.js';
import { TONES } from '../lib/sound.js';
import { timeAgo } from '../lib/format.js';
import { showCodes } from './auth.jsx';
import { mediaProblem } from './voice.jsx';
import { PermList } from './dash.jsx';
import { resizeImage } from '../lib/image.js';

function Section({ title, children, note }) {
  return (
    <section class="card set">
      <h2>{title}</h2>
      {note && <p class="muted">{note}</p>}
      {children}
    </section>
  );
}

function ProfileSection() {
  const me = app.me;
  const [f, setF] = useState({ name: me.name, username: me.username, bio: me.bio, website: me.website, links: me.links || [] }), max = me.pro ? 400 : 150;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef(); useBus('me', () => setBusy((b) => (b ? false : b === false ? 0 : false)));
  const changed = f.name !== me.name || f.username !== me.username || f.bio !== me.bio || f.website !== me.website || JSON.stringify(f.links) !== JSON.stringify(me.links || []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  function done(p) {
    app.me = p; saveMe();
    bus.emit('me');
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { done(await api.updateProfile({ ...f, links: me.pro ? f.links : undefined })); setF((x) => ({ ...x, links: app.me.links || [] })); toast('Profile saved'); } catch (er) { setErr(er.message); } finally { setBusy(false); }
  }
  async function pick(e) {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const r = await cropSquare(picked, 400);
      const up = await uploadImage(r.blob, r.w, r.h);
      done(await api.updateProfile({ avatar: up.id }));
      toast('Profile photo updated');
    } catch (er) { toast(er.message, 'error'); }
  }
  const cover = useRef();
  async function pickCover(e) {
    const f0 = e.target.files[0]; e.target.value = ''; if (!f0) return;
    try { const r = await resizeImage(f0, 1600), up = await uploadImage(r.blob, r.w, r.h); done(await api.updateProfile({ cover: up.id })); toast('Cover photo updated'); } catch (er) { toast(er.message, 'error'); }
  }
  async function remove() {
    try { done(await api.updateProfile({ avatar: null })); toast('Profile photo removed'); } catch (er) { toast(er.message, 'error'); }
  }
  return (
    <Section title="Profile">
      <div class={cx('cover', !me.cover && 'none')}>{me.cover && <Img id={me.cover} alt="" />}</div>
      <div class="row-btns cov-b"><input ref={cover} type="file" accept="image/*" hidden onChange={pickCover} /><button type="button" class="btn ghost sm" onClick={() => cover.current.click()}>{me.cover ? 'Change cover' : 'Add a cover photo'}</button>{me.cover && <button type="button" class="btn ghost sm" onClick={async () => { try { done(await api.updateProfile({ cover: null })); } catch (er) { toast(er.message, 'error'); } }}>Remove cover</button>}</div>
      <div class="set-av">
        <Avatar user={me} size={72} />
        <div>
          <b>{me.username}</b>
          <div class="row-btns">
            <input ref={file} type="file" accept="image/*" hidden onChange={pick} />
            <button type="button" class="btn ghost sm" onClick={() => file.current.click()}>Change photo</button>
            <button type="button" class="btn ghost sm" onClick={() => openers.emojiFace()}>Use an emoji</button>
            {me.avatar && <button type="button" class="btn ghost sm" onClick={remove}>Remove</button>}
          </div>
        </div>
      </div>
      <form class="form" onSubmit={save}>
        <label class="lbl" for="s-name">Name</label>
        <input id="s-name" class="fld" maxLength={50} value={f.name} onInput={set('name')} />
        <label class="lbl" for="s-user">Username</label>
        <input id="s-user" class="fld" maxLength={30} autocapitalize="none" value={f.username} onInput={set('username')} />
        <label class="lbl" for="s-bio">Bio</label>
        <textarea id="s-bio" class="fld" rows={3} maxLength={max} value={f.bio} onInput={set('bio')} />
        <div class="count muted">{f.bio.length}/{max}</div>
        <label class="lbl" for="s-web">Website</label>
        <input id="s-web" class="fld" type="url" maxLength={100} placeholder="https://" value={f.website} onInput={set('website')} />
        {me.pro ? <><div class="lbl">More links</div>{f.links.map((l, i) => { const put = (k) => (e) => setF({ ...f, links: f.links.map((x, n) => (n === i ? { ...x, [k]: e.target.value } : x)) }); return <div class="lk-r" key={i}><input class="fld" maxLength={30} placeholder="Name" aria-label={'Name of link ' + (i + 1)} value={l.t} onInput={put('t')} /><input class="fld" maxLength={200} placeholder="https://" aria-label={'Address of link ' + (i + 1)} value={l.u} onInput={put('u')} /></div>; })}{f.links.length < 5 && <button type="button" class="btn ghost sm" onClick={() => setF({ ...f, links: [...f.links, { t: '', u: '' }] })}><I n="plus" s={16} /> Add a link</button>}<p class="hint">Clear an address to remove the link.</p></> : <p class="hint">With <a href="#/pro">Cench Pro</a> you get a longer bio and five more links.</p>}
        {err && <p class="form-err" role="alert">{err}</p>}
        <button type="submit" class="btn primary" disabled={!changed || busy}>Save changes</button>
      </form>
    </Section>
  );
}

function PrivacySection() {
  const [me, setMe] = useState(app.me), p = me.prefs;
  const apply = (r) => { app.me = r; saveMe(); setMe(r); bus.emit('me'); };
  const go = (fn, t) => fn.then((r) => { apply(r); toast(t || 'Saved'); }, (e) => { toast(e.message, 'error'); setMe({ ...app.me }); });
  const sw = (k, l, sub) => <label class="switch-row"><span>{l}<small class="muted">{sub}</small></span><input type="checkbox" class="switch" checked={p[k]} onChange={(e) => go(api.setPrefs({ [k]: e.target.checked }))} /></label>;
  const who = (k, l) => <label class="switch-row"><span>{l}</span><select class="fld sel" value={p[k]} onChange={(e) => go(api.setPrefs({ [k]: e.target.value }))}><option value="all">Everyone</option><option value="following">People I follow</option></select></label>;
  return (
    <Section title="Privacy">
      <label class="switch-row"><span>Private account<small class="muted">Only people you approve can see your posts and stories.</small></span><input type="checkbox" class="switch" checked={me.private} onChange={(e) => go(api.updateProfile({ private: e.target.checked }), e.target.checked ? 'Your account is private' : 'Your account is public')} /></label>
      {sw('discoverable', 'Show me in search', 'When this is off, people need your exact username to find you.')}
      <label class="switch-row"><span>Show when I was last online<small class="muted">When this is off, you cannot see it for others either.</small></span><input type="checkbox" class="switch" checked={p.lastSeen === 'all'} onChange={(e) => go(api.setPrefs({ lastSeen: e.target.checked ? 'all' : 'none' }))} /></label>
      {sw('receipts', 'Read receipts', 'When this is off, you cannot see when others read your messages.')}
      {who('whoMessage', 'Who can message me first')}{who('whoCall', 'Who can call me')}{who('whoGroup', 'Who can add me to groups')}
    </Section>
  );
}

const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
function AlertsSection() {
  const [on, setOn] = useState(null), [busy, setBusy] = useState(false), [snd, setSnd] = useState(app.me.prefs.sound), [al, setAl] = useState(app.me.prefs.alerts), can = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && app.pushKey;
  const reg = () => navigator.serviceWorker.ready, look = async () => setOn(!!(can && (await (await reg()).pushManager.getSubscription())));
  if (on === null) { setOn(false); if (can) look().catch(() => {}); }
  async function toggle(e) {
    const want = e.target.checked; setBusy(true);
    try {
      const pm = (await reg()).pushManager;
      if (want) { if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.'); const s = await pm.subscribe({ userVisibleOnly: true, applicationServerKey: b64(app.pushKey) }); await api.pushOn({ sub: s.toJSON() }); toast('Notifications are on for this device'); }
      else { const s = await pm.getSubscription(); if (s) { await api.pushOff({ endpoint: s.endpoint }); await s.unsubscribe(); } toast('Notifications are off for this device'); }
    } catch (x) { toast(x.message, 'error'); }
    await look().catch(() => {}); setBusy(false);
  }
  return (
    <Section title="Notifications and sound">
      {can ? <label class="switch-row"><span>Notify me on this device<small class="muted">For calls and messages when Blue Cench is closed. On iPhone, first add it to your Home Screen.</small></span><input type="checkbox" class="switch" checked={!!on} disabled={busy} onChange={toggle} /></label> : <p class="muted">Notifications while the app is closed need a secure https:// address and a browser that supports them.</p>}
      <div class="lbl">Tell me about</div>
      {[['likes', 'Likes'], ['comments', 'Comments and replies'], ['follows', 'New followers'], ['stories', 'Reactions to my stories'], ['groups', 'Being added or mentioned in groups']].map(([k, l]) => <label class="switch-row slim" key={k}><span>{l}</span><input type="checkbox" class="switch" checked={al[k]} onChange={(e) => { const v = { ...al, [k]: e.target.checked }; setAl(v); api.setPrefs({ alerts: v }).then((m) => { app.me = m; saveMe(); }, (x) => { toast(x.message, 'error'); setAl(al); }); }} /></label>)}
      <div class="lbl">Message sound</div>
      <div class="st-g names">{[['chime', 'Chime'], ['pop', 'Pop'], ['drop', 'Drop'], ['bell', 'Bell'], ['marimba', 'Marimba'], ['bubble', 'Bubble'], ['space', 'Space'], ['drum', 'Drum'], ['off', 'Off']].map(([v, l]) => <button key={v} type="button" class={cx(snd === v && 'on')} aria-pressed={snd === v} onClick={() => { setSnd(v); TONES[v](); api.setPrefs({ sound: v }).then((m) => { app.me = m; saveMe(); }, (x) => toast(x.message, 'error')); }}>{l}</button>)}</div>
      <Quiet />
    </Section>
  );
}
function Quiet() {
  const [z, setZ] = useState(app.me.prefs.quiet || { on: false, from: 1320, to: 420 }), hm = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'), num = (s) => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };
  const save = (o) => { const v = { ...z, ...o, tz: -new Date().getTimezoneOffset() }; setZ(v); api.setPrefs({ quiet: v }).then((m) => { app.me = m; saveMe(); }, (x) => toast(x.message, 'error')); };
  return <><label class="switch-row"><span>Quiet hours<small class="muted">No notifications for messages at this time. Calls still ring.</small></span><input type="checkbox" class="switch" checked={z.on} onChange={(e) => save({ on: e.target.checked })} /></label>{z.on && <div class="row qh"><input type="time" class="fld" aria-label="Quiet from" value={hm(z.from)} onChange={(e) => e.target.value && save({ from: num(e.target.value) })} /><span>to</span><input type="time" class="fld" aria-label="Quiet until" value={hm(z.to)} onChange={(e) => e.target.value && save({ to: num(e.target.value) })} /></div>}</>;
}
function TestSection() {
  const [r, setR] = useState(null);
  async function run() {
    const out = [], add = (ok, t) => { out.push({ ok, t }); setR([...out]); }; setR([]);
    add(window.isSecureContext, window.isSecureContext ? 'Secure address' : mediaProblem(null, 'microphone and camera'));
    for (const [what, k] of [['microphone', 'audio'], ['camera', 'video']]) try { const s = await navigator.mediaDevices.getUserMedia({ [k]: true }); add(true, 'The ' + what + ' works: ' + s.getTracks()[0].label); s.getTracks().forEach((t) => t.stop()); } catch (e) { add(false, mediaProblem(e, what)); }
    try {
      const ice = await api.ice(), seen = new Set(), pc = new RTCPeerConnection(ice); pc.createDataChannel('t');
      await new Promise(async (ok) => { pc.onicecandidate = (e) => (e.candidate ? seen.add(e.candidate.type || / typ (\w+)/.exec(e.candidate.candidate)?.[1]) : ok()); await pc.setLocalDescription(await pc.createOffer()); setTimeout(ok, 8000); }); pc.close();
      add(seen.has('srflx') || seen.has('relay'), seen.has('srflx') || seen.has('relay') ? 'Calls outside your Wi-Fi: your public address was found' : 'Calls may only work on this Wi-Fi: your public address was not found');
      add(ice.relay ? seen.has('relay') : null, ice.relay ? (seen.has('relay') ? 'The relay server works, so calls connect on strict mobile networks too' : 'The relay server did not answer') : 'No relay server is set up. Some mobile networks will not connect. The README explains how to add one.');
    } catch { add(false, 'This browser cannot make calls.'); }
  }
  return <Section title="Call check" note="Tests your microphone, camera and network for calls."><button type="button" class="btn ghost" onClick={run}>Run the check</button>{r && <ul class="checks">{r.map((x) => <li key={x.t} class={x.ok ? 'ok' : x.ok === null ? 'info' : 'no'}><I n={x.ok ? 'check' : x.ok === null ? 'info' : 'x'} s={16} /> {x.t}</li>)}</ul>}</Section>;
}

function ThemeSection() {
  const [t, setT] = useState(getThemePref());
  const pick = (v) => { setT(v); setThemePref(v); };
  return (
    <Section title="Appearance">
      <div class="seg-tabs" role="radiogroup" aria-label="Theme">
        {[['dark', 'Dark', 'moon'], ['light', 'Light', 'sun'], ['system', 'Device', 'sliders']].map(([v, l, ic]) => (
          <button key={v} type="button" role="radio" aria-checked={t === v} class={cx('tab', t === v && 'on')} onClick={() => pick(v)}><I n={ic} s={18} /> {l}</button>
        ))}
      </div>
    </Section>
  );
}

function LookSection() {
  const [, t] = useState(0), set = (k, v) => { setPref(k, v); t((x) => x + 1); }; useBus('look', () => t((x) => x + 1));
  const big = matchMedia('(min-width:1100px)').matches ? 'chats' : 'home';
  return <Section title="Your look" note="Colours, message shapes, fonts, backgrounds, picture frames and more."><a class="btn primary" href="#/studio"><I n="palette" s={18} /> Open the Design studio</a>
    <div class="lbl">Open Blue Cench on</div><div class="seg-tabs" role="radiogroup">{[['chats', 'Chats'], ['home', 'Home']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={pref('start', big) === v} class={cx('tab', pref('start', big) === v && 'on')} onClick={() => set('start', v)}>{l}</button>)}</div>
    <div class="lbl">App lock</div><button type="button" class="btn ghost" onClick={() => open('lockSetup')}><I n="lock" s={17} /> {hasLock() ? 'Change or turn off the lock' : 'Lock the app with a code'}</button></Section>;
}
async function myData() { try { const d = await api.myData(), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'my-blue-cench.json'; a.click(); } catch (e) { toast(e.message, 'error'); } }
const FACES = ['😎', '🦁', '👑', '🐼', '🦊', '🐯', '🦍', '🚀', '⚽', '🎧', '🎮', '💎', '🔥', '🌹', '🐘', '🦅', '🤖', '👻', '🥷', '🧑🏾‍🚀', '🎨', '🍀', '🌙', '⚡'];
openers.emojiFace = () => openOverlay(({ close }) => {
  const old = app.me.avatar?.startsWith('e:') ? app.me.avatar.split(':') : null, [e, setE] = useState(old ? old.slice(2).join(':') : '😎'), [bg, setBg] = useState(old ? old[1] : 'g9'), [more, setMore] = useState(false);
  const save = async () => { try { app.me = await api.updateProfile({ emoji: { e, bg } }); saveMe(); bus.emit('me'); close(); toast('Your picture is an emoji now'); } catch (x) { toast(x.message, 'error'); } };
  return <Dialog title="Emoji picture" close={close} footer={<button type="button" class="btn primary block" onClick={save}>Use this picture</button>}><div class="face-p"><Avatar user={{ name: 'x', avatar: 'e:' + bg + ':' + e }} size={132} /></div><div class="bgpick">{BGS.map((b) => <button key={b} type="button" class={cx('bgdot', b, bg === b && 'on')} aria-label={'Background ' + b.slice(1)} onClick={() => setBg(b)} />)}</div>{more ? <EmojiPicker onPick={setE} /> : <div class="faces">{FACES.map((x) => <button key={x} type="button" class={cx(e === x && 'on')} aria-label={x} onClick={() => setE(x)}>{x}</button>)}<button type="button" onClick={() => setMore(true)} aria-label="More emojis"><I n="plus" /></button></div>}<p class="muted small">Your photo is replaced. You can add a photo again in Settings.</p></Dialog>;
}, { label: 'Emoji picture' });
function PasswordSection() {
  const [f, setF] = useState({ a: '', b: '', c: '' });
  const [msg, setMsg] = useState({ err: '', ok: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    if (f.b !== f.c) return setMsg({ err: 'The new passwords do not match.', ok: '' });
    setBusy(true);
    try {
      await api.changePassword({ oldPassword: f.a, newPassword: f.b });
      setF({ a: '', b: '', c: '' });
      setMsg({ err: '', ok: 'Password changed. Other devices were logged out.' });
    } catch (er) { setMsg({ err: er.message, ok: '' }); } finally { setBusy(false); }
  }
  return (
    <Section title="Password">
      <form class="form" onSubmit={save}>
        <label class="lbl" for="pw-a">Current password</label>
        <input id="pw-a" class="fld" type="password" autocomplete="current-password" value={f.a} onInput={set('a')} />
        <label class="lbl" for="pw-b">New password</label>
        <input id="pw-b" class="fld" type="password" autocomplete="new-password" minLength={8} value={f.b} onInput={set('b')} />
        <label class="lbl" for="pw-c">Repeat the new password</label>
        <input id="pw-c" class="fld" type="password" autocomplete="new-password" value={f.c} onInput={set('c')} />
        {msg.err && <p class="form-err" role="alert">{msg.err}</p>}
        {msg.ok && <p class="form-ok" role="status">{msg.ok}</p>}
        <button type="submit" class="btn ghost" disabled={busy || !f.a || f.b.length < 8}>Change password</button>
      </form>
    </Section>
  );
}

function RecoverySection() {
  const [pw, setPw] = useState(''), [mail, setMail] = useState(app.me.email || ''), [err, setErr] = useState(''), [me, setMe] = useState(app.me);
  const codes = async () => { try { showCodes((await api.recoveryCodes({ password: pw })).codes); setPw(''); setErr(''); } catch (e) { setErr(e.message); } };
  const save = async () => { try { const r = await api.setEmail({ email: mail, password: pw }); app.me = r.me; saveMe(); setMe(r.me); setPw(''); setErr(''); toast(r.sent ? 'Saved. Open the link we sent to your email.' : 'Email saved'); } catch (e) { setErr(e.message); } };
  return (
    <Section title="Account recovery" note={'You have ' + me.codesLeft + ' recovery codes left. Making new ones cancels the old ones.'}>
      <div class="form">
        <label class="lbl" for="r-m">Email{me.email && (me.emailOk ? ' (confirmed)' : ' (not confirmed)')}</label><input id="r-m" class="fld" type="email" autocomplete="email" value={mail} onInput={(e) => setMail(e.target.value)} />
        {!app.mail && <p class="hint">This server cannot send email yet, so use recovery codes to reset a password.</p>}
        <label class="lbl" for="r-p">Current password</label><input id="r-p" class="fld" type="password" autocomplete="current-password" value={pw} onInput={(e) => setPw(e.target.value)} />
        {err && <p class="form-err" role="alert">{err}</p>}
        <div class="row-btns"><button type="button" class="btn ghost" disabled={!pw} onClick={codes}>New recovery codes</button><button type="button" class="btn ghost" disabled={!pw || (mail === (me.email || '') && me.emailOk)} onClick={save}>Save email</button></div>
      </div>
    </Section>
  );
}
const device = (ua) => (/iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unknown device') + ', ' + (/Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser');
function SessionsSection() {
  const S = useLoad(() => api.sessions(), []);
  return <Section title="Where you are logged in">{!S.data ? <Spinner /> : S.data.items.map((x) => <div class="urow" key={x.id}><span class="urow-t"><b>{device(x.ua)}{x.current && ' (this device)'}</b><span class="muted">{x.current ? 'Active now' : 'Last used ' + timeAgo(x.last_at)}, {x.ip}</span></span>{!x.current && <button type="button" class="btn ghost sm end" onClick={() => api.endSession({ id: x.id }).then(S.reload, (e) => toast(e.message, 'error'))}>Log out</button>}</div>)}</Section>;
}

function BlockedSection() {
  const B = useLoad(() => api.blocked(), []);
  async function unblock(u) {
    try { await api.unblock({ userId: u.id }); B.set((d) => ({ ...d, items: d.items.filter((x) => x.id !== u.id) })); toast('Unblocked @' + u.username); } catch (er) { toast(er.message, 'error'); }
  }
  return (
    <Section title="Blocked accounts">
      {!B.data ? <Spinner /> : B.data.items.length ? (
        B.data.items.map((u) => <UserRow key={u.id} user={u} size={40} right={<button type="button" class="btn ghost sm" onClick={() => unblock(u)}>Unblock</button>} />)
      ) : <p class="muted">You have not blocked anyone.</p>}
    </Section>
  );
}

function DeleteDialog({ close }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.deleteAccount({ password: pw });
      forget();
      close();
      bus.emit('loggedout');
      toast('Your account was deleted');
    } catch (er) { setErr(er.message); setBusy(false); }
  }
  return (
    <Dialog title="Delete your account" close={close}>
      <form class="form" onSubmit={go}>
        <p>This permanently deletes your profile, posts, comments, stories and messages. It cannot be undone.</p>
        <label class="lbl" for="del-pw">Enter your password to confirm</label>
        <input id="del-pw" class="fld" type="password" autocomplete="current-password" value={pw} onInput={(e) => setPw(e.target.value)} data-autofocus />
        {err && <p class="form-err" role="alert">{err}</p>}
        <button type="submit" class="btn danger" disabled={!pw || busy}>Delete my account</button>
      </form>
    </Dialog>
  );
}

export function SettingsPage() {
  return (
    <div class="settings">
      <PageHead title="Settings" />
      <ProfileSection />
      <Section title="Permissions" note="What this device lets Blue Cench use."><PermList /></Section>
      <PrivacySection />
      <AlertsSection />
      <TestSection />
      <ThemeSection />
      <LookSection />
      <PasswordSection />
      <RecoverySection />
      <SessionsSection />
      <BlockedSection />
      <Section title="Your account">
        <div class="row-btns">
          <a class="btn ghost" href="#/business">{app.me.kind === 'business' ? 'Your business page' : 'Create a business page'}</a>
          <button type="button" class="btn ghost" onClick={myData}>Download my data</button>
          <button type="button" class="btn ghost" onClick={() => open('keys')}>Keyboard shortcuts</button>
          <button type="button" class="btn ghost" onClick={doLogout}>Log out</button>
          <button type="button" class="btn ghost danger-t" onClick={() => openOverlay(({ close }) => <DeleteDialog close={close} />, { label: 'Delete your account' })}>Delete account</button>
        </div>
      </Section>
      <Legal />
    </div>
  );
}
