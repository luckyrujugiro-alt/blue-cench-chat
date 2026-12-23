// Small helpers around a chat: planned messages, saved messages, numbers about a chat, quick answers, reading aloud, export, and the tools that need no internet.
import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, bus, useLoad, openOverlay, openers, toast, go } from '../state.js';
import { cx, Avatar, Spinner, Empty, ErrorBox, PageHead } from './common.jsx';
import { Dialog, confirmBox } from './overlays.jsx';
import { localTime } from './cards.jsx';
import { plain } from '../lib/rich.jsx';
import { timeAgo } from '../lib/format.js';
import { Fx } from './fx.jsx';
import { whistle } from '../lib/sound.js';
const err = (e) => toast(e.message, 'error');

// ---------- effects that play when a message arrives ----------
export const EFFECTS = { confetti: ['Confetti', '🎉'], hearts: ['Hearts', '💖'], fire: ['Fire', '🔥'], snow: ['Snow', '❄️'], stars: ['Stars', '⭐'], bubbles: ['Bubbles', '🫧'], shake: ['Shake', '🫨'], big: ['Loud', '📣'], ink: ['Hidden until tapped', '🫣'] };
export function FxShow() { const [k, setK] = useState(null), t = useRef(0); useEffect(() => bus.on('mfx', (x) => { if (['shake', 'big', 'ink'].includes(x)) return; setK(x); clearTimeout(t.current); t.current = setTimeout(() => setK(null), 3800); }), []); return k ? <div class="mfx" aria-hidden="true"><Fx key={k} k={k} burst /></div> : null; }

// ---------- later ----------
const when = (hr, mi = 0, add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); d.setHours(hr, mi, 0, 0); return d.getTime(); };
export const pickTime = (title, ok, done) => openOverlay(({ close }) => {
  const [v, setV] = useState(localTime(Date.now() + 36e5)), quick = [['In 1 hour', Date.now() + 36e5], new Date().getHours() < 19 && ['This evening, 20:00', when(20)], ['Tomorrow, 8:00', when(8, 0, 1)], ['In a week', Date.now() + 6048e5]].filter(Boolean);
  const end = (t) => { if (!(t > Date.now())) return toast('Choose a time in the future.', 'error'); close(); done(t); };
  return <Dialog title={title} close={close}><div class="form">{quick.map(([l, t]) => <button key={l} type="button" class="sheet-i" onClick={() => end(t)}><I n="clock" s={20} /><span>{l}</span></button>)}<label class="lbl" for="lt-t">Another time</label><input id="lt-t" class="fld" type="datetime-local" value={v} onInput={(e) => setV(e.target.value)} /><button type="button" class="btn primary" onClick={() => end(new Date(v).getTime())}>{ok}</button></div></Dialog>;
}, { label: title });
export const sendLater = (convId, text, ok) => pickTime('Send later', 'Plan it', (at) => api.later({ convId, text, at }).then(() => { ok?.(); toast('It will be sent ' + new Date(at).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })); }, err));
export const remindMe = (m) => pickTime('Remind me', 'Remind me', (at) => api.later({ convId: m.convId, msgId: m.id, at }).then(() => toast('You will get a reminder'), err));

// ---------- one page for everything kept ----------
export function KeptPage() {
  const [tab, setTab] = useState('star'), S = useLoad(() => api.starred(), []), L = useLoad(() => api.laters(), []);
  return <div class="settings"><PageHead title="Kept for you" /><div class="seg-tabs">{[['star', 'Saved messages'], ['later', 'Planned and reminders']].map(([k, l]) => <button key={k} type="button" class={cx('tab', tab === k && 'on')} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
    <section class="card set">{tab === 'star' ? (S.error ? <ErrorBox error={S.error} retry={S.reload} /> : !S.data ? <Spinner /> : !S.data.items.length ? <Empty icon="star" title="No saved messages" text="Open the menu of a message and choose Save message." /> : S.data.items.map((m) => <div class="urow" key={m.id}><Avatar user={m.from} size={40} /><button type="button" class="urow-t kept-t" onClick={() => { app.jumpTo = m.id; go('#/messages/' + m.convId); }}><b>{m.from.name}{m.chat && ', ' + m.chat}</b><span>{plain(m.text) || { image: 'Photo', video: 'Video', voice: 'Voice note', file: m.data?.name || 'File' }[m.kind] || 'Message'}</span><small class="muted">{timeAgo(m.at)}</small></button><button type="button" class="ibtn" aria-label="Remove from saved" onClick={() => api.star({ id: m.id, on: false }).then(S.reload, err)}><I n="x" s={18} /></button></div>))
      : L.error ? <ErrorBox error={L.error} retry={L.reload} /> : !L.data ? <Spinner /> : !L.data.items.length ? <Empty icon="clock" title="Nothing planned" text="Write a message, press the clock next to Send and choose Send later." /> : L.data.items.map((x) => <div class="urow" key={x.id}><span class="tag-ic sm"><I n={x.kind === 'send' ? 'send' : 'bell'} s={18} /></span><span class="urow-t"><b>{x.kind === 'send' ? 'To ' : 'Reminder, '}{x.title}</b><span>{plain(x.text) || 'Message'}</span><small class="muted">{new Date(x.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span><button type="button" class="btn ghost sm end" onClick={() => api.dropLater({ id: x.id }).then(L.reload, err)}>Cancel</button></div>)}</section></div>;
}
// ---------- numbers about one chat ----------
const KIND = { text: 'Texts', image: 'Photos', video: 'Videos', voice: 'Voice notes', file: 'Files', sticker: 'Stickers', gift: 'Gifts', card: 'Polls and games', location: 'Places', drop: 'Large files', post: 'Posts', story: 'Story replies', note: 'Note replies' };
openers.chatStats = (c) => openOverlay(({ close }) => {
  const S = useLoad(() => api.chatStats({ id: c.id, tz: -new Date().getTimezoneOffset() }), []), d = S.data, top = d ? Math.max(1, ...d.hours) : 1, best = d ? d.hours.indexOf(Math.max(...d.hours)) : 0;
  return <Dialog title="This chat in numbers" close={close}>{S.error ? <ErrorBox error={S.error} retry={S.reload} /> : !d ? <Spinner /> : !d.total ? <p class="muted pad">No messages yet.</p> : <div class="cst">
    <div class="cst-t"><span><b>{d.total}</b>messages</span><span><b>{d.streak}</b>{d.streak === 1 ? 'day' : 'days'} in a row</span><span><b>{d.days}</b>{d.days === 1 ? 'day' : 'days'} with a message</span></div>
    <h3 class="sect">Who writes</h3>{d.who.map((x) => <div class="cst-w" key={x.user.id}><Avatar user={x.user} size={32} /><span><b>{x.user.name}</b><i><u style={{ width: (x.n / d.who[0].n) * 100 + '%' }} /></i></span><em>{x.n}</em></div>)}
    <h3 class="sect">Hours of the day</h3><div class="cst-h" role="img" aria-label={'Busiest around ' + best + ':00'}>{d.hours.map((n, i) => <i key={i} title={i + ':00, ' + n} style={{ height: 6 + (n / top) * 94 + '%' }} />)}</div><p class="muted small">Busiest around {best}:00. First message {new Date(d.first).toLocaleDateString()}.</p>
    <h3 class="sect">What you send each other</h3><div class="pills">{d.kinds.map((k) => <span class="pill" key={k.kind}>{KIND[k.kind] || k.kind} {k.n}</span>)}</div></div>}</Dialog>;
}, { label: 'This chat in numbers' });
export async function exportChat(c, name) {
  try { toast('Getting the messages'); let all = [], before; for (let i = 0; i < 200; i++) { const r = await api.messages({ convId: c.id, before }); all = [...r.items, ...all]; if (!r.next) break; before = r.next; }
    const txt = all.filter((m) => !m.deleted && m.kind !== 'system').map((m) => `[${new Date(m.at).toLocaleString()}] ${m.from.name}: ${m.text ? plain(m.text) : '(' + (KIND[m.kind] || m.kind).toLowerCase().replace(/s$/, '') + ')'}`).join('\r\n'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/plain' })); a.download = 'chat-' + name.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) + '.txt'; a.click(); } catch (e) { err(e); }
}
// ---------- reading aloud ----------
export const canSpeak = () => 'speechSynthesis' in window;
export function speak(t) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(plain(t).slice(0, 2000)); u.lang = navigator.language; speechSynthesis.speak(u); }
// ---------- quick answers ----------
const QK = 'bc.quick'; export const quicks = () => { try { return JSON.parse(localStorage.getItem(QK)) || null; } catch { return null; } };
const START = ['I am on my way', 'Call you later', 'Thank you!', 'Where are you?', 'Can we talk?'];
openers.quick = (use) => openOverlay(({ close }) => {
  const [l, setL] = useState(quicks() || START), [v, setV] = useState(''), save = (x) => { setL(x); try { localStorage.setItem(QK, JSON.stringify(x)); } catch {} };
  return <Dialog title="Quick answers" close={close}>{l.map((x) => <div class="urow" key={x}><button type="button" class="urow-t kept-t" onClick={() => { close(); use(x); }}>{x}</button><button type="button" class="ibtn" aria-label={'Remove ' + x} onClick={() => save(l.filter((y) => y !== x))}><I n="x" s={16} /></button></div>)}<form class="row st-code" onSubmit={(e) => { e.preventDefault(); const t = v.trim(); if (t && !l.includes(t)) save([...l, t].slice(-40)); setV(''); }}><input class="fld" maxLength={300} placeholder="Add your own" aria-label="New quick answer" value={v} onInput={(e) => setV(e.target.value)} /><button type="submit" class="btn primary" disabled={!v.trim()}>Add</button></form></Dialog>;
}, { label: 'Quick answers' });
// ---------- a sum inside a message: 12*4= ----------
export function sum(text) {
  const m = /(?:^|\s)([\d\s.,+\-*/x×÷()%]{3,60})=$/.exec(text); if (!m || !/\d\s*[+\-*/x×÷%]\s*[\d(]/.test(m[1])) return null;
  const s = m[1].replace(/[x×]/g, '*').replace(/÷/g, '/').replace(/,/g, '').replace(/\s/g, ''); let i = 0;
  const atom = () => { if (s[i] === '-') { i++; return -atom(); } if (s[i] === '(') { i++; const v = add(); if (s[i++] !== ')') throw 0; return v; } const n = /^\d*\.?\d+/.exec(s.slice(i)); if (!n) throw 0; i += n[0].length; return +n[0]; };
  const mul = () => { let v = atom(); while ('*/%'.includes(s[i] || ' ')) { const o = s[i++], b = atom(); v = o === '*' ? v * b : o === '/' ? v / b : v % b; } return v; }, add = () => { let v = mul(); while ('+-'.includes(s[i] || ' ')) { const o = s[i++], b = mul(); v = o === '+' ? v + b : v - b; } return v; };
  try { const v = add(); return i === s.length && Number.isFinite(v) ? String(+v.toFixed(8)) : null; } catch { return null; }
}
// ---------- tools that need nothing but the device ----------
export const bigText = (t) => openOverlay(({ close }) => { const n = t.length, s = n < 12 ? 22 : n < 30 ? 14 : n < 80 ? 9 : 6; return <div class="bigt" onClick={() => close()} style={{ fontSize: `min(${s}vw,${s * 1.6}vh)` }}>{t}<small>Tap to close</small></div>; }, { kind: 'full', label: 'Big text' });
const MORSE = '... --- ...';
function Signal({ close }) { // slow on purpose: fast flashing can harm people with epilepsy
  const [on, setOn] = useState(false), [go2, setGo] = useState(false);
  useEffect(() => { if (!go2) return; let i = 0, t, dead; const step = () => { if (dead) return; const c = MORSE[i % (MORSE.length + 1)]; i++; if (c === '.' || c === '-') { setOn(true); t = setTimeout(() => { setOn(false); t = setTimeout(step, 400); }, c === '.' ? 400 : 1200); } else t = setTimeout(step, c ? 800 : 2400); }; step(); let w; navigator.wakeLock?.request('screen').then((x) => { w = x; if (dead) x.release(); }, () => {}); return () => { dead = true; clearTimeout(t); w?.release(); setOn(false); }; }, [go2]);
  return <div class={cx('sig', on && 'on')}><button type="button" class="btn primary" onClick={() => setGo(!go2)}>{go2 ? 'Stop' : 'Start the SOS light'}</button><p>The screen blinks SOS slowly. Turn your brightness up.</p><button type="button" class="btn ghost" onClick={() => close()}>Close</button></div>;
}
openers.deviceTools = ({ sos } = {}) => openOverlay(({ close }) => {
  const [t, setT] = useState('');
  return <Dialog title="Offline tools" close={close}><p class="muted">These work with no internet and no signal.</p>
    {sos && <button type="button" class="btn danger block sos-b" onClick={async () => { close(); if (await confirmBox({ title: 'Call for help?', text: 'Every Blue Cench device in range, and those they can reach, will sound an alarm with your name. This does not call the police or an ambulance.', ok: 'Call for help', danger: true })) sos(); }}><I n="horn" s={20} /> Call for help nearby</button>}
    <form class="row st-code" onSubmit={(e) => { e.preventDefault(); if (t.trim()) bigText(t.trim()); }}><input class="fld" maxLength={160} placeholder="Words to show very big" aria-label="Big text" value={t} onInput={(e) => setT(e.target.value)} /><button type="submit" class="btn primary" disabled={!t.trim()}>Show</button></form>
    <button type="button" class="sheet-i" onClick={() => whistle()}><I n="speaker" s={20} /><span>Whistle, so people can find you</span></button>
    <button type="button" class="sheet-i" onClick={() => openOverlay(({ close: c }) => <Signal close={c} />, { kind: 'full', label: 'SOS light' })}><I n="sun" s={20} /><span>SOS light with the screen</span></button>
    <button type="button" class="sheet-i" onClick={() => { close(); openers.quickNotes(); }}><I n="edit" s={20} /><span>Notebook on this device</span></button></Dialog>;
}, { label: 'Offline tools' });
openers.quickNotes = () => openOverlay(({ close }) => { const [v, setV] = useState(() => { try { return localStorage.getItem('bc.notebook') || ''; } catch { return ''; } }); return <Dialog title="Notebook" close={close}><p class="muted">Stays on this device only.</p><textarea class="fld ntb" rows={14} maxLength={100000} aria-label="Notebook" value={v} onInput={(e) => { setV(e.target.value); try { localStorage.setItem('bc.notebook', e.target.value); } catch {} }} data-autofocus /></Dialog>; }, { label: 'Notebook' });
// ---------- ideas from the people who use the app ----------
openers.idea = () => openOverlay(({ close }) => { const [t, setT] = useState(''), go2 = async (e) => { e.preventDefault(); try { await api.report({ kind: 'idea', text: t, id: 'idea', reason: 'Idea' }); close(); toast('Thank you. The owner will read your idea.'); } catch (x) { err(x); } }; return <Dialog title="Your idea" close={close}><form class="form" onSubmit={go2}><p class="muted">What should Blue Cench do next? The owner reads every idea.</p><textarea class="fld" rows={5} maxLength={600} value={t} onInput={(e) => setT(e.target.value)} aria-label="Your idea" data-autofocus /><button type="submit" class="btn primary" disabled={t.trim().length < 4}>Send idea</button></form></Dialog>; }, { label: 'Your idea' });
openers.keys = () => openOverlay(({ close }) => <Dialog title="Keyboard shortcuts" close={close}><div class="keys">{[['Ctrl + K', 'Search'], ['Ctrl + /', 'This list'], ['Alt + 1 to 5', 'Chats, Home, Calls, Stories, Nearby'], ['Alt + N', 'New message'], ['Ctrl + B, I, U', 'Bold, italic, underline'], ['Enter', 'Send'], ['Shift + Enter', 'New line'], ['Arrow up', 'Edit your last message'], ['Escape', 'Close or cancel'], ['/', 'Commands in a message, like /poll or /dice']].map(([k, l]) => <div key={k}><kbd>{k}</kbd><span>{l}</span></div>)}</div></Dialog>, { label: 'Keyboard shortcuts' });
addEventListener('keydown', (e) => { if (!app.me) return; if ((e.ctrlKey || e.metaKey) && e.key === '/') { e.preventDefault(); openers.keys(); } else if (e.altKey && !e.ctrlKey && /^[1-5]$/.test(e.key)) { e.preventDefault(); go(['#/messages', '#/', '#/calls', '#/stories', '#/nearby'][e.key - 1]); } else if (e.altKey && !e.ctrlKey && e.code === 'KeyN') { e.preventDefault(); openers.newMessage?.(); } });
export const COMMANDS = { poll: 'Make a poll', list: 'Make a list', event: 'Plan an event', dice: 'Roll two dice', coin: 'Toss a coin', pick: 'Pick for us, like /pick tea, juice', xo: 'Play tic-tac-toe', four: 'Play four in a row', draw: 'Draw something', later: 'Send later, like /later See you', note: 'Write to yourself', shrug: '¯\\_(ツ)_/¯', flip: '(╯°□°)╯︵ ┻━┻' };
