import { render } from 'preact';
import { useState } from 'preact/hooks';
import { api, initApi, restoreSession, forget } from './api.js';
import { app, bus, useBus, applyTheme, applyLook, getThemePref, pref, startRouter, closeAllOverlays, toast } from './state.js';
import { Mark, GradientDefs } from './ui/common.jsx';
import { OverlayHost } from './ui/overlays.jsx';
import { AuthPage } from './ui/auth.jsx';
import { CallHost } from './ui/callui.jsx';
import { CallCard } from './ui/nearbycall.jsx';
import { nearby, hasNative } from './nearby/host.js';
import { Shell } from './ui/app.jsx';
import { Toasts } from './ui/toasts.jsx';
import { LockScreen } from './ui/lock.jsx';

function Splash() { return <div class="splash"><GradientDefs /><Mark size={84} glow /></div>; }
function Offline({ retry }) {
  return (
    <div class="splash">
      <GradientDefs />
      <Mark size={84} glow />
      <h1>Cannot reach Blue Cench</h1>
      <p>Check your internet connection. If you run the server yourself, check that it is still running.</p>
      <button type="button" class="btn primary" onClick={retry}>Try again</button>
    </div>
  );
}
// Tell the server when a page breaks, so it can be fixed. Never what somebody wrote.
let told = 0;
const tellProblem = (message, detail) => { if (told++ < 5 && app.me && message && !/ResizeObserver|Script error/.test(message)) api.problem({ message: String(message), detail: location.hash.split('/')[1] + '\n' + String(detail || '') }).catch(() => {}); };
addEventListener('error', (e) => tellProblem(e.message, e.error?.stack)); addEventListener('unhandledrejection', (e) => { const r = e.reason; if (r && !r.code && r.name !== 'AbortError' && r.name !== 'NotAllowedError') tellProblem(r.message || r, r.stack); });
function Root() {
  const [authed, setAuthed] = useState(!!app.me);
  useBus('authed', () => { setAuthed(true); if (hasNative()) nearby().catch(() => {}); });
  useBus('loggedout', () => {
    closeAllOverlays();
    history.replaceState(null, '', '#/');
    setAuthed(false);
  });
  useBus('expired', () => {
    if (!app.me) return;
    forget();
    toast('Your session ended. Please log in again.', 'error');
    bus.emit('loggedout');
  });
  return (
    <>
      {authed ? <Shell /> : <AuthPage />}
      {authed && <CallHost />}
      {hasNative() && <CallCard />}
      <OverlayHost />
      {authed && <LockScreen />}
      <Toasts />
    </>
  );
}

const root = document.getElementById('app');
async function boot() {
  applyTheme(); applyLook(); setInterval(() => getThemePref() === 'clock' && applyTheme(), 60000);
  render(<Splash />, root);
  try {
    const p = initApi();
    p.catch(() => {});
    await restoreSession();
    if (!app.me) await p;
  } catch (e) {
    render(<Offline retry={boot} />, root);
    return;
  }
  // Large screens open on the chat dashboard. Settings has a choice for this.
  if (location.hash.length < 3 && pref('start', matchMedia('(min-width:1100px)').matches ? 'chats' : 'home') === 'chats') history.replaceState(null, '', '#/messages');
  startRouter();
  render(<Root />, root);
  if (hasNative() && app.me) nearby().catch(() => {});
}
boot();
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
