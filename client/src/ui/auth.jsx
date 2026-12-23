import { WorldCard } from '../lib/world.jsx';
import { Legal } from './common.jsx';
import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, authenticate, uploadImage, saveMe } from '../api.js';
import { app, bus, openOverlay, useLoad, toast } from '../state.js';
import { cx, Mark, Word, GradientDefs, Spinner, Empty, copyText, useDebounced, Avatar, Verified } from './common.jsx';
import { cropSquare } from '../lib/image.js';
import { Fx, Scene, Festive } from './fx.jsx';
import { TypingPill } from './typing.jsx';
import { Dialog } from './overlays.jsx';

export function CodesDialog({ codes, close }) {
  const txt = 'Blue Cench recovery codes for @' + app.me.username + '\nEach code works once.\n\n' + codes.join('\n');
  return (
    <Dialog title="Save your recovery codes" close={close} footer={<button type="button" class="btn primary block" onClick={() => close()}>I saved them</button>}>
      <p>If you forget your password, one of these codes lets you choose a new one. Each code works once. This is the only time they are shown.</p>
      <ul class="codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
      <div class="row-btns"><button type="button" class="btn ghost" onClick={() => copyText(txt, 'Codes copied')}>Copy</button><a class="btn ghost" download="blue-cench-recovery-codes.txt" href={'data:text/plain;charset=utf-8,' + encodeURIComponent(txt)}>Save as a file</a></div>
    </Dialog>
  );
}
export { num3 };
export const showCodes = (codes) => openOverlay(({ close }) => <CodesDialog codes={codes} close={close} />, { label: 'Recovery codes', sticky: true, noEsc: true });

const Pass = ({ id, v, set, ...p }) => { const [see, setSee] = useState(false); return <span class="pass"><input id={id} class="fld" type={see ? 'text' : 'password'} value={v} onInput={set} {...p} /><button type="button" class="ibtn sm" onClick={() => setSee(!see)} aria-label={see ? 'Hide password' : 'Show password'} aria-pressed={see}><I n={see ? 'slash' : 'eye'} s={18} /></button></span>; };
const strong = (p) => (p.length < 8 ? 0 : 1 + (p.length > 11) + (/[^a-z]/i.test(p) && /[a-z]/i.test(p)));
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }));
const HOW = [['lucky', 'Lucky (Cench) told me', 'crown'], ['friend', 'A friend', 'users'], ['whatsapp', 'WhatsApp', 'chat'], ['instagram', 'Instagram', 'camera'], ['tiktok', 'TikTok', 'music'], ['youtube', 'YouTube', 'play'], ['school', 'At school', 'book'], ['search', 'I searched for it', 'search'], ['other', 'Another way', 'more']];
const num3 = (n) => String(n || '').replace(/(\d{3})(?=\d)/g, '$1 ');
// Creating an account, one question at a time.
function SignUp({ toLogin }) {
  const remote = app.firstRun && !['localhost', '127.0.0.1'].includes(location.hostname);
  const [i, setI] = useState(0), [f, setF] = useState({ name: '', username: '', d: '', m: '', y: '', password: '', source: '', email: '', setupCode: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [chk, setChk] = useState(null), [done, setDone] = useState(null), [follow, setFollow] = useState(true), [pic, setPic] = useState(null), box = useRef(), file = useRef(), now = useRef(f);
  const set = (k) => (e) => { setErr(''); now.current = { ...now.current, [k]: e?.target ? e.target.value : e }; setF(now.current); }, y0 = new Date().getFullYear(), born = f.y && f.m && f.d ? `${f.y}-${String(f.m).padStart(2, '0')}-${String(f.d).padStart(2, '0')}` : '';
  const uq = useDebounced(f.username.trim(), 300);
  useEffect(() => { if (uq.length < 3) return setChk(null); let on = true; api.checkName({ username: uq }).then((r) => on && setChk({ u: uq, ...r }), () => {}); return () => { on = false; }; }, [uq]);
  useEffect(() => { box.current?.querySelector('input,select')?.focus(); }, [i]);
  const name = <><h2>What is your name?</h2><p class="muted">Friends find you with it. You can change it later.</p><label class="lbl" for="a-name">Name</label><input id="a-name" class="fld" value={f.name} onInput={set('name')} autocomplete="name" maxLength={50} /></>;
  const user = <><h2>Choose a username</h2><p class="muted">Nobody else can have the same one.</p><label class="lbl" for="a-username">Username</label><span class="uchk"><input id="a-username" class="fld" value={f.username} onInput={set('username')} autocomplete="username" autocapitalize="none" spellcheck={false} maxLength={30} />{chk?.u === f.username.trim() && <I n={chk.ok ? 'check' : 'x'} s={18} sw={3} class={chk.ok ? 'ok' : 'no'} />}</span>{chk?.u === f.username.trim() && !chk.ok && <p class="hint" role="status">{chk.why}</p>}{chk?.ideas?.length > 0 && <div class="chips">{chk.ideas.map((x) => <button type="button" class="chip btn-chip" key={x} onClick={() => set('username')(x)}>{x}</button>)}</div>}</>;
  const bday = <><span class="step-ic"><I n="cake" s={40} /></span><h2>Add your birthday</h2><p class="muted">This stays private. Nobody sees it on your profile. Use your own birthday, even for a business.</p><div class="bday">{[['m', 'Month', MONTHS.map((x, n) => [n + 1, x])], ['d', 'Day', Array.from({ length: 31 }, (_, n) => [n + 1, n + 1])], ['y', 'Year', Array.from({ length: 100 }, (_, n) => [y0 - n, y0 - n])]].map(([k, l, o]) => <label key={k}><span class="lbl">{l}</span><select id={'a-' + k} class="fld" value={f[k]} onChange={set(k)}><option value="">{l}</option>{o.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>)}</div></>;
  const s2 = strong(f.password), pass = <><h2>Create a password</h2><p class="muted">At least 8 characters that others cannot guess.</p><label class="lbl" for="a-password">Password</label><Pass id="a-password" v={f.password} set={set('password')} autocomplete="new-password" />{f.password && <div class={'pw-m s' + s2} role="status"><i /><i /><i /><span>{['Too short', 'Okay', 'Good', 'Strong'][s2]}</span></div>}<label class="lbl" for="a-email">Email (optional, to reset your password)</label><input id="a-email" class="fld" type="email" autocomplete="email" value={f.email} onInput={set('email')} />{remote && <><label class="lbl" for="a-setupCode">Setup code</label><input id="a-setupCode" class="fld" autocomplete="off" value={f.setupCode} onInput={set('setupCode')} /><p class="hint">The setup code is shown in the window where the server runs.</p></>}</>;
  const how = <><h2>How did you find Blue Cench?</h2><p class="muted">It helps the owner know what works.</p><div class="how-g" role="radiogroup" aria-label="How did you find Blue Cench?">{HOW.map(([k, l, ic]) => <button key={k} type="button" role="radio" aria-checked={f.source === k} class={cx(f.source === k && 'on')} onClick={() => set('source')(k)}><I n={ic} s={20} />{l}</button>)}</div></>;
  const steps = [name, user, bday, pass, ...(app.firstRun ? [] : [how])], last = i === steps.length - 1;
  async function next(e) {
    e.preventDefault(); setErr(''); setBusy(true); const f = now.current, born = f.y && f.m && f.d ? `${f.y}-${String(f.m).padStart(2, '0')}-${String(f.d).padStart(2, '0')}` : ''; // the newest answers, even after a very fast tap
    try {
      if (i === 0 && !f.name.trim()) throw new Error('Enter your name.');
      if (i === 1) { const r = await api.checkName({ username: f.username }); setChk({ u: f.username.trim(), ...r }); if (!r.ok) { setBusy(false); return; } }
      if (i === 2) { if (!born) throw new Error('Choose the month, day and year.'); await api.checkBirthday({ born }); }
      if (i === 3 && f.password.length < 8) throw new Error('Your password needs at least 8 characters.');
      if (!last) { setI(i + 1); setBusy(false); return; }
      const r = await authenticate('signup', { username: f.username, name: f.name, password: f.password, email: f.email, setupCode: f.setupCode, source: f.source, born }); setDone(r);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  async function photo(e) { const x = e.target.files[0]; e.target.value = ''; if (!x) return; try { const r = await cropSquare(x, 400), u = await uploadImage(r.blob, r.w, r.h); app.me = await api.updateProfile({ avatar: u.id }); saveMe(); setPic(1); } catch (er) { toast(er.message, 'error'); } }
  const enter = async () => { if (done.owner && follow) await api.follow({ userId: done.owner.id }).catch(() => {}); bus.emit('authed'); setTimeout(() => showCodes(done.codes), 150); };
  if (done) return <div class="step" key="done"><Fx k="confetti" /><button type="button" class="wel-av" onClick={() => file.current.click()} aria-label="Add a profile photo"><Avatar user={app.me} size={104} /><i><I n="camera" s={18} /></i></button><input ref={file} type="file" accept="image/*" hidden onChange={photo} /><h2>Welcome, {app.me.name.split(' ')[0]}</h2><p class="muted">{pic ? 'Looking good.' : 'Tap the picture to add your photo.'}</p>
    <div class="num-card"><span>Your Cench number</span><b>{num3(app.me.num)}</b><button type="button" class="btn ghost sm" onClick={() => copyText(app.me.num, 'Number copied')}>Copy</button></div><p class="hint">Anyone on this Blue Cench can call or message you with this number.</p>
    {done.owner && <label class="wel-o"><Avatar user={done.owner} size={44} /><span class="urow-t"><b class="uname">{done.owner.name}{done.owner.verified && <Verified k={done.owner.verified} />}</b><span class="muted">Follow the owner of Blue Cench</span></span><input type="checkbox" class="switch" checked={follow} onChange={(e) => setFollow(e.target.checked)} /></label>}
    <button type="button" class="btn primary block" onClick={enter}>Start chatting</button></div>;
  return <form class="step form" key={i} onSubmit={next} ref={box} noValidate>
    <div class="step-h">{i > 0 && <button type="button" class="ibtn sm" onClick={() => { setErr(''); setI(i - 1); }} aria-label="Back"><I n="left" s={20} /></button>}<div class="step-p" role="progressbar" aria-valuemin="1" aria-valuemax={steps.length} aria-valuenow={i + 1} aria-label={'Step ' + (i + 1) + ' of ' + steps.length}>{steps.map((_, n) => <i key={n} class={cx(n <= i && 'on')} />)}</div></div>
    {app.firstRun && i === 0 && <p class="notice">You are setting up this server. The first account you create becomes the founder and gets the golden tick.</p>}
    {steps[i]}{err && <p class="form-err" role="alert">{err}</p>}
    <button type="submit" class="btn primary block" disabled={busy}>{busy ? 'One moment' : last ? 'Create account' : 'Next'}</button>
    <p class="auth-switch">Have an account? <button type="button" class="lnk-btn" onClick={toLogin}>Log in</button></p></form>;
}
// A small picture of the app, drawn with the app's own parts.
const Show = () => <div class="show" aria-hidden="true"><div class="show-p"><header><span class="av-em g9"><i>🦁</i></span><b>Keza</b><em>Online</em></header><p class="a">Are you there?</p><p class="b">Yes. No internet here, only Nearby</p><p class="a">Send me the film, 4 GB</p><p class="b">On its way</p><TypingPill users={[{ name: 'Keza', username: 'keza', avatar: 'e:g9:🦁' }]} /></div></div>;
export function AuthPage() {
  const token = location.hash.startsWith('#/reset/') ? location.hash.slice(8) : '';
  const [mode, setMode] = useState(token ? 'token' : app.firstRun ? 'signup' : 'login');
  const [f, setF] = useState({ username: '', password: '', code: '' }), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }), to = (m) => { setMode(m); setErr(''); setOk(''); };
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await authenticate(mode === 'login' ? 'login' : 'resetPassword', { ...f, token }); if (mode === 'token') history.replaceState(null, '', '#/'); bus.emit('authed'); } catch (x) { setErr(x.message); setBusy(false); }
  }
  const T = { login: ['Log in', 'Log in'], code: ['Reset your password', 'Set new password'], token: ['Choose a new password', 'Set new password'] }[mode];
  return (
    <div class="auth">
      <GradientDefs /><Scene /><Festive />
      <section class="auth-art"><Show /><div class="auth-copy"><h1>Connect beyond the internet</h1><p>Chat, call and send files of any size, online or straight between devices.</p></div></section>
      <section class="auth-form"><div class="auth-card">
        <span class="brand"><Mark size={58} glow /> <Word /></span>
        {mode === 'signup' ? <SignUp toLogin={() => to('login')} /> : <>
        {mode !== 'login' && <h2>{T[0]}</h2>}
        <form onSubmit={submit} class="form">
          {mode !== 'token' && <><label class="lbl" for="a-username">{mode === 'login' ? 'Username, email or Cench number' : 'Username'}</label><input id="a-username" class="fld" value={f.username} onInput={set('username')} autocomplete="username" autocapitalize="none" spellcheck={false} required /></>}
          {mode === 'code' && <><label class="lbl" for="a-code">Recovery code</label><input id="a-code" class="fld" value={f.code} onInput={set('code')} autocapitalize="none" autocomplete="off" placeholder="abcde-fghij" required /></>}
          <label class="lbl" for="a-password">{mode === 'login' ? 'Password' : 'New password'}</label><Pass id="a-password" v={f.password} set={set('password')} autocomplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 8} required />
          {mode !== 'login' && <p class="hint">Use at least 8 characters.</p>}
          {err && <p class="form-err" role="alert">{err}</p>}{ok && <p class="form-ok" role="status">{ok}</p>}
          <button type="submit" class="btn primary block" disabled={busy}>{busy ? 'One moment' : T[1]}</button>
        </form>
        {mode === 'login' && <p class="auth-switch"><button type="button" class="lnk-btn quiet" onClick={() => to('code')}>Forgot your password?</button></p>}
        {mode === 'code' && app.mail && <p class="auth-switch">No code? <button type="button" class="lnk-btn" disabled={!f.username} onClick={() => api.forgot({ username: f.username }).then(() => setOk('If this account has a confirmed email, a reset link is on its way.'), (x) => setErr(x.message))}>Email me a reset link</button></p>}
        {mode === 'login' ? <div class="auth-new"><button type="button" class="btn ghost block" onClick={() => to('signup')}>Create new account</button></div> : <p class="auth-switch">Have an account? <button type="button" class="lnk-btn" onClick={() => to('login')}>Log in</button></p>}</>}
        <WorldCard />
        {/BlueCenchApp/.test(navigator.userAgent) && <p class="center"><a class="lnk" href="bluecench://nearby">Back to Nearby</a></p>}
      </div><Legal /></section>
    </div>
  );
}
export function VerifyPage({ token }) {
  const V = useLoad(() => api.verifyEmail({ token }), [token]);
  return V.loading ? <Spinner /> : <Empty icon={V.error ? 'info' : 'check'} title={V.error ? 'That did not work' : 'Email confirmed'} text={V.error ? V.error.message : 'You can now use your email to log in and to reset your password.'}><a class="btn primary" href="#/">Continue</a></Empty>;
}
