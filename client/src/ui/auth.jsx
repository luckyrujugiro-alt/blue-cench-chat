import { useState } from 'preact/hooks';
import { api, authenticate } from '../api.js';
import { app, bus, openOverlay, useLoad } from '../state.js';
import { Mark, Word, GradientDefs, Spinner, Empty, copyText } from './common.jsx';
import { Dialog } from './overlays.jsx';

// Concentric signal rings around the mark, like a Bluetooth pulse leaving a device.
const Signal = () => <div class="signal" aria-hidden="true"><i /><i /><i /><i /><Mark size={170} glow /></div>;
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
export const showCodes = (codes) => openOverlay(({ close }) => <CodesDialog codes={codes} close={close} />, { label: 'Recovery codes', sticky: true, noEsc: true });

export function AuthPage() {
  const token = location.hash.startsWith('#/reset/') ? location.hash.slice(8) : '';
  const [mode, setMode] = useState(token ? 'token' : app.firstRun ? 'signup' : 'login');
  const [f, setF] = useState({ username: '', name: '', email: '', password: '', code: '', setupCode: '' }), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }), to = (m) => { setMode(m); setErr(''); setOk(''); };
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await authenticate(mode === 'signup' ? 'signup' : mode === 'login' ? 'login' : 'resetPassword', { ...f, token });
      if (mode === 'token') history.replaceState(null, '', '#/');
      bus.emit('authed'); if (r.codes) setTimeout(() => showCodes(r.codes), 100);
    } catch (x) { setErr(x.message); setBusy(false); }
  }
  const field = (k, l, p = {}) => <><label class="lbl" for={'a-' + k}>{l}</label><input id={'a-' + k} class="fld" value={f[k]} onInput={set(k)} {...p} /></>;
  const T = { login: ['Log in', 'Log in'], signup: ['Create your account', 'Sign up'], code: ['Reset your password', 'Set new password'], token: ['Choose a new password', 'Set new password'] }[mode];
  const remote = app.firstRun && !['localhost', '127.0.0.1'].includes(location.hostname);
  return (
    <div class="auth">
      <GradientDefs />
      <section class="auth-art"><Signal /><div class="auth-copy"><span class="brand"><Mark size={52} glow /> <Word /></span><h1>Connect. Communicate. Create.</h1><p>Chat, call and share online, or straight between devices when there is no internet.</p></div></section>
      <section class="auth-form"><div class="auth-card">
        <span class="brand sm"><Mark size={38} glow /> <Word /></span>
        <h2>{T[0]}</h2>
        {app.firstRun && mode === 'signup' && <p class="notice">You are setting up this server. The first account you create becomes the founder.</p>}
        <form onSubmit={submit} class="form">
          {mode !== 'token' && field('username', mode === 'login' ? 'Username or email' : 'Username', { autocomplete: 'username', autocapitalize: 'none', spellcheck: false, required: true })}
          {mode === 'signup' && field('name', 'Name', { autocomplete: 'name', maxLength: 50 })}
          {mode === 'signup' && field('email', 'Email (optional)', { type: 'email', autocomplete: 'email' })}
          {mode === 'code' && field('code', 'Recovery code', { autocapitalize: 'none', autocomplete: 'off', placeholder: 'abcde-fghij', required: true })}
          {field('password', mode === 'login' || mode === 'signup' ? 'Password' : 'New password', { type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', minLength: mode === 'login' ? undefined : 8, required: true })}
          {mode === 'signup' && remote && field('setupCode', 'Setup code', { autocomplete: 'off' })}
          {mode === 'signup' && remote && <p class="hint">The setup code is shown in the window where the server runs.</p>}
          {mode !== 'login' && <p class="hint">Use at least 8 characters.</p>}
          {err && <p class="form-err" role="alert">{err}</p>}{ok && <p class="form-ok" role="status">{ok}</p>}
          <button type="submit" class="btn primary block" disabled={busy}>{busy ? 'One moment' : T[1]}</button>
        </form>
        {mode === 'code' && app.mail && <p class="auth-switch">No code? <button type="button" class="lnk-btn" disabled={!f.username} onClick={() => api.forgot({ username: f.username }).then(() => setOk('If this account has a confirmed email, a reset link is on its way.'), (x) => setErr(x.message))}>Email me a reset link</button></p>}
        {/BlueCenchApp/.test(navigator.userAgent) && <p class="center"><a class="lnk" href="bluecench://nearby">Back to Nearby</a></p>}
        <p class="auth-switch">{mode === 'login' ? <>New to Blue Cench? <button type="button" class="lnk-btn" onClick={() => to('signup')}>Create an account</button></> : <>Have an account? <button type="button" class="lnk-btn" onClick={() => to('login')}>Log in</button></>}</p>
        {mode === 'login' && <p class="auth-switch"><button type="button" class="lnk-btn quiet" onClick={() => to('code')}>Forgot your password?</button></p>}
      </div></section>
    </div>
  );
}
export function VerifyPage({ token }) {
  const V = useLoad(() => api.verifyEmail({ token }), [token]);
  return V.loading ? <Spinner /> : <Empty icon={V.error ? 'info' : 'check'} title={V.error ? 'That did not work' : 'Email confirmed'} text={V.error ? V.error.message : 'You can now use your email to log in and to reset your password.'}><a class="btn primary" href="#/">Continue</a></Empty>;
}
