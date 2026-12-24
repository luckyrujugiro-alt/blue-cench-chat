// A link and a QR code, so anyone with a browser can join, iPhones included.
import { useState, useEffect } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import { I } from '../lib/icons.jsx';
import { app, openOverlay, openers, toast } from '../state.js';
import { copyText } from './common.jsx';
import { Dialog } from './overlays.jsx';
export function Qr({ text }) { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return <svg class="qr-c" viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={'QR code for ' + text}><rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" /><path d={d} fill="#04070d" /></svg>; }
openers.invite = () => openOverlay(({ close }) => {
  const app_ = window.bcNative && ['windows', 'linux'].includes(window.bcNative.platform), local = /^(localhost|127\.)/.test(location.hostname), [url, setUrl] = useState(local ? '' : location.origin), [note, setNote] = useState(''), [err, setErr] = useState('');
  useEffect(() => { if (!app_) return; window.bcNative.call('shared').then((u) => u && setUrl(u)); return window.bcNative.on((e) => { if (e.t !== 'share') return; if (e.note) setNote(e.note); if (e.url === '') { setUrl(''); setNote(''); } }); }, []);
  const say = 'Chat with me on Blue Cench: ' + url + (app.me?.num ? '\nMy Cench number is ' + app.me.num : '');
  const make = async () => { setErr(''); setNote('Getting ready'); try { setUrl(await window.bcNative.call('share')); } catch (e) { setErr(e.message); } setNote(''); };
  return <Dialog title="Invite people" close={close}>
    {url ? <div class="inv"><Qr text={url} /><p class="inv-u">{url}</p><div class="row-btns"><button type="button" class="btn primary" onClick={() => copyText(url)}>Copy link</button><a class="btn ghost" href={'sms:?&body=' + encodeURIComponent(say)}>SMS</a><a class="btn ghost" href={'https://wa.me/?text=' + encodeURIComponent(say)} target="_blank" rel="noopener noreferrer">WhatsApp</a>{app_ && <button type="button" class="btn ghost" onClick={() => window.bcNative.call('unshare').then(() => { setUrl(''); toast('The link no longer works'); })}>Stop the link</button>}</div>
      <ul><li><b>iPhone:</b> open the link in Safari, tap Share, then Add to Home Screen.</li><li><b>Android and computers:</b> open the link in any browser.</li></ul>{app_ && <p class="notice">The link works while Blue Cench is open on this computer and online. You get a new link each time you start it. Anyone who has the link can create an account.</p>}</div>
      : app_ ? <div class="inv"><span class="perm-i"><I n="link" s={22} /></span><p>Make a link that opens this Blue Cench on any iPhone, Android phone or computer, anywhere with internet. It is free and goes through Cloudflare.</p>{err && <p class="form-err" role="alert">{err}</p>}<button type="button" class="btn primary block" disabled={!!note} onClick={make}>{note || 'Make a link'}</button><p class="muted small">The first time, this downloads a small program from Cloudflare, about 55 MB.</p></div>
        : <p class="muted">This page is open on the computer that runs it. To make a link, use the Blue Cench app for Windows or Linux, or run share-online-windows.bat.</p>}
  </Dialog>;
}, { label: 'Invite people' });
