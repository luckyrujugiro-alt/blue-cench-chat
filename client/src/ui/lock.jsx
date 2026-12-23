// A code that locks Blue Cench on this device. Only a slow hash of the code is kept, never the code.
import { useState, useEffect, useRef } from 'preact/hooks';
import { doLogout } from '../api.js';
import { app, bus, useBus, openOverlay, openers, toast } from '../state.js';
import { Mark, Avatar } from './common.jsx';
import { Dialog } from './overlays.jsx';
const K = 'bc.lock', get = () => { try { return JSON.parse(localStorage.getItem(K)); } catch { return null; } }, put = (v) => { try { v ? localStorage.setItem(K, JSON.stringify(v)) : localStorage.removeItem(K); } catch {} };
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hash(pin, salt) { const s = new TextEncoder(), k = await crypto.subtle.importKey('raw', s.encode(pin), 'PBKDF2', false, ['deriveBits']); return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: s.encode(salt), iterations: 210000 }, k, 256)); }
export const hasLock = () => !!get();
let shut = !!get(), hid = 0;
document.addEventListener('visibilitychange', () => { const L = get(); if (document.hidden) hid = Date.now(); else if (L && hid && Date.now() - hid > (L.wait ?? 60000)) { shut = true; bus.emit('lock'); } });
export const lockNow = () => { if (get()) { shut = true; bus.emit('lock'); } };
export function LockScreen() {
  const [, t] = useState(0), [v, setV] = useState(''), [bad, setBad] = useState(''), ref = useRef(), L = get(); useBus('lock', () => t((x) => x + 1)); useBus('loggedout', () => { put(null); shut = false; t((x) => x + 1); });
  const on = shut && L && app.me; useEffect(() => { document.documentElement.classList.toggle('locked', !!on); if (on) ref.current?.focus(); }, [on]);
  if (!on) return null;
  const go = async (e) => { e.preventDefault(); const now = Date.now(); if (L.until > now) return setBad('Too many tries. Wait ' + Math.ceil((L.until - now) / 1000) + ' seconds.'); if ((await hash(v, L.salt)) === L.hash) { put({ ...L, bad: 0, until: 0 }); shut = false; setV(''); setBad(''); t((x) => x + 1); } else { const n = (L.bad || 0) + 1; put({ ...L, bad: n, until: n >= 5 ? now + Math.min(3600e3, 3e4 * 2 ** (n - 5)) : 0 }); setV(''); setBad('That code is not right.'); } };
  return <div class="lkscr" role="dialog" aria-modal="true" aria-label="Locked"><form onSubmit={go}><Mark size={74} glow /><Avatar user={app.me} size={72} /><b>Blue Cench is locked</b><input ref={ref} class="fld" type="password" inputMode="numeric" autocomplete="off" maxLength={12} value={v} onInput={(e) => setV(e.target.value)} aria-label="Code" /><button type="submit" class="btn primary block" disabled={v.length < 4}>Unlock</button><p class="form-err" role="alert">{bad}</p><button type="button" class="lnk-btn" onClick={doLogout}>Forgot the code? Log out</button></form></div>;
}
openers.lockSetup = () => openOverlay(({ close }) => {
  const L = get(), [a, setA] = useState(''), [b, setB] = useState(''), [w, setW] = useState(String(L?.wait ?? 60000));
  const save = async (e) => { e.preventDefault(); if (a !== b) return toast('The two codes are different.', 'error'); const salt = hex(crypto.getRandomValues(new Uint8Array(16))); put({ salt, hash: await hash(a, salt), wait: +w }); close(); bus.emit('look'); toast('The lock is on'); };
  return <Dialog title="App lock" close={close}><form class="form" onSubmit={save}><p class="muted">Asks for a code when you come back to Blue Cench on this device. It keeps other people out of the app. It does not encrypt this device.</p><label class="lbl" for="lk-a">New code, 4 to 12 digits</label><input id="lk-a" class="fld" type="password" inputMode="numeric" pattern="[0-9]{4,12}" maxLength={12} autocomplete="off" value={a} onInput={(e) => setA(e.target.value.replace(/\D/g, ''))} data-autofocus /><label class="lbl" for="lk-b">Repeat the code</label><input id="lk-b" class="fld" type="password" inputMode="numeric" maxLength={12} autocomplete="off" value={b} onInput={(e) => setB(e.target.value.replace(/\D/g, ''))} /><label class="lbl" for="lk-w">Lock after</label><select id="lk-w" class="fld sel" value={w} onChange={(e) => setW(e.target.value)}><option value="0">Leaving the app</option><option value="60000">1 minute away</option><option value="600000">10 minutes away</option><option value="3600000">1 hour away</option></select><div class="row-btns"><button type="submit" class="btn primary" disabled={a.length < 4 || !b}>Turn on</button>{L && <button type="button" class="btn ghost" onClick={() => { put(null); close(); bus.emit('look'); toast('The lock is off'); }}>Turn off</button>}</div></form></Dialog>;
}, { label: 'App lock' });
