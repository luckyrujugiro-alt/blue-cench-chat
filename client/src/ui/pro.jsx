// Cench Pro: the member card, trying styles on, plans, gifts. Nobody pays inside the app: the owner confirms each payment, then Pro switches on.
import { useState, useRef, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, saveMe } from '../api.js';
import { app, bus, useBus, useLoad, toast, go, openOverlay, openers } from '../state.js';
import { cx, Avatar, Mark, Mood, Verified, ProTag, nm, PageHead, Spinner, ErrorBox, copyText } from './common.jsx';
import { PRO_DECO, worn } from '../lib/look.js';
import { fullDate, plural } from '../lib/format.js';
import { PROW } from './walls.js';
import { Fx } from './fx.jsx';
import { Dialog } from './overlays.jsx';
import { Qr } from './invite.jsx';
export const money = (n, c) => Number(n).toLocaleString() + ' ' + c;
const mb = (n) => (n >= 1073741824 ? +(n / 1073741824).toFixed(1) + ' GB' : Math.round(n / 1048576) + ' MB');
const num3 = (n) => String(n || '').replace(/(\d{3})(?=\d)/g, '$1 '), day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const left = () => (app.me.role === 'founder' ? 999 : Math.ceil((app.me.proUntil - Date.now()) / 864e5));

export function ProCard() {
  const [, t] = useState(0); useBus('me', () => t((x) => x + 1)); const on = app.me.pro, boss = app.me.role === 'founder', d = left();
  return <section class="pro-c"><I n="crown" s={38} class="pro-i" /><b>Cench Pro <em>{on ? 'Active' : 'Premium'}</em></b><p>{boss ? 'Yours for ever. You own it.' : on ? (d <= 3 ? plural(d, 'day') + ' left' : 'Until ' + day(app.me.proUntil)) : 'Styles your friends can see.'}</p><a class="btn primary" href="#/pro">{on ? 'Open Pro' : 'See Pro'} <I n="right" s={16} /></a></section>;
}

// The member card. It tilts a little with the mouse; the pattern is imigongo, the wall art of Rwanda.
export function MemberCard({ u, on, until, boss }) {
  const ref = useRef();
  const tilt = (e) => { const b = ref.current.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height; ref.current.style.cssText = `--rx:${((0.5 - y) * 12).toFixed(1)}deg;--ry:${((x - 0.5) * 16).toFixed(1)}deg;--gx:${(x * 100).toFixed(0)}%;--gy:${(y * 100).toFixed(0)}%`; };
  return <div class="mc-w"><div class={cx('mc', !on && 'off')} ref={ref} onPointerMove={(e) => e.pointerType === 'mouse' && tilt(e)} onPointerLeave={() => { ref.current.style.cssText = ''; }}>
    <i class="mc-p" aria-hidden="true" /><i class="mc-g" aria-hidden="true" />
    <header><Mark size={34} /><b>Cench Pro</b><I n={worn(u, 'badge') || 'crown'} s={26} class={'pb-' + (worn(u, 'badge') || 'crown')} /></header>
    <p class="mc-n">{num3(u.num)}</p>
    <footer><Avatar user={u} size={46} /><span><b>{u.name}</b><small>@{u.username}</small></span><span class="mc-d"><small>{boss ? 'Owner' : on ? 'Valid until' : 'Not active'}</small><b>{boss ? 'For ever' : on ? day(until) : 'Yours next'}</b></span></footer></div></div>;
}

// Mobile money in Rwanda: *182*1*1* sends inside one network, *182*1*2* to the other one. 078 and 079 are MTN, 072 and 073 Airtel.
export const netOf = (phone) => (/^07[89]/.test(phone) ? 'MTN' : 'Airtel');
export const payCode = (net, phone, amount) => (/^07[2389]\d{7}$/.test(phone) && Number.isInteger(amount) && amount > 0 ? `*182*1*${net === netOf(phone) ? 1 : 2}*${phone}*${amount}#` : '');
const phone3 = (n) => n.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');
function PayByPhone({ p, amount, onPay }) {
  const [net, setNet] = useState('MTN'), [qr, setQr] = useState(false), code = payCode(net, p.phone, amount), tel = 'tel:' + code.replace('#', '%23'), touch = matchMedia('(pointer: coarse)').matches; if (!code) return null;
  return <div class="mm"><div class="mm-n" role="radiogroup" aria-label="Your mobile money">{[['MTN', 'MTN MoMo'], ['Airtel', 'Airtel Money']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={net === v} class={cx('mm-' + v, net === v && 'on')} onClick={() => setNet(v)}><i /><span>{l}</span></button>)}</div>
    {touch ? <a class={cx('mm-go', 'mm-' + net)} href={tel} onClick={onPay}><I n="phone" s={20} /> Pay {money(amount, p.currency)}</a> : <div class="mm-q"><Qr text={tel} /><div><b>Pay with your phone</b><p>Scan this with your phone's camera. It opens the phone app with everything filled in.</p></div></div>}
    <ol class="mm-s"><li>{touch ? 'Your phone app opens with the number and the amount filled in. Press call.' : 'Press call on your phone.'}</li><li>Check that it says <b>{p.payName || phone3(p.phone)}</b> and <b>{money(amount, p.currency)}</b>.</li><li>Enter your PIN on the {net} screen only. Never write it in this app.</li></ol>
    <div class="mm-c"><code>{code}</code><button type="button" class="btn ghost sm" onClick={() => { copyText(code, 'Code copied. Paste it in your phone app.'); onPay(); }}><I n="copy" s={15} /> Copy</button>{touch && <button type="button" class="btn ghost sm" aria-expanded={qr} onClick={() => setQr(!qr)}>Another phone</button>}</div>{qr && <div class="mm-q"><Qr text={tel} /><p>Scan this with the other phone.</p></div>}</div>;
}
const KINDS = [['frame', 'Frame'], ['name', 'Name'], ['bub', 'Messages'], ['badge', 'Badge'], ['page', 'Profile']];
// Try a style on. Everybody can look; wearing it needs Pro.
export function Wardrobe({ onNeed }) {
  const me = app.me, have = me.deco || {}, first = { frame: 'aurora', name: 'holo', bub: 'plasma', badge: 'spark', page: 'nebula' };
  const [k, setK] = useState('frame'), [d, setD] = useState(() => (me.pro && KINDS.some(([x]) => Object.hasOwn(PRO_DECO[x], have[x] || '')) ? { ...have } : { ...have, ...first })), [busy, setBusy] = useState(false);
  const u = { ...me, pro: true, deco: d }, same = KINDS.every(([x]) => (d[x] || '') === (have[x] || ''));
  const wear = async (o, say) => { setBusy(true); try { app.me = await api.updateProfile({ deco: o }); saveMe(); bus.emit('me'); toast(say); } catch (e) { toast(e.message, 'error'); } setBusy(false); };
  const art = (v) => (k === 'frame' ? <Avatar user={{ ...me, pro: true, deco: { frame: v } }} size={54} /> : k === 'name' ? <span class={'nm nm-' + v}>{me.name.split(' ')[0]}</span> : k === 'bub' ? <span class={'wd-b pbub pb-' + v}><i class="bub-in">Hey</i></span> : k === 'badge' ? <I n={v} s={26} class={'pro-n pb-' + v} /> : <span class={'wd-p pg-c pc-' + v} />);
  return <section class="wd"><div class="wd-v">
      <div class={cx('wd-t', worn(u, 'page') && 'pg-c pc-' + worn(u, 'page'))} /><div class="wd-u"><Avatar user={u} size={88} /><h3><span class={nm(u)}>{u.name}</span>{u.verified && <Verified k={u.verified} />}<ProTag u={u} s={20} /><Mood u={u} /></h3><small>@{u.username}</small></div>
      <div class="wd-c"><div class={cx('bub mine first last', d.bub && 'pbub pb-' + d.bub)}><div class="bub-col"><div class="bub-in"><span class="bub-t">This is how my friends see me now.</span></div></div></div><div class="bub theirs first last"><div class="bub-col"><div class="bub-in"><span class="bub-t">Wow. How did you do that?</span></div></div></div></div></div>
    <div class="wd-s"><h2>Try it on</h2><p class="muted">Everyone who opens your chat or profile sees this, on every device.</p>
      <div class="seg-tabs" role="tablist" aria-label="What to change">{KINDS.map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={k === v} class={cx('tab', k === v && 'on')} onClick={() => setK(v)}>{l}</button>)}</div>
      <div class={'wd-g g-' + k}>{Object.entries(PRO_DECO[k]).map(([v, l]) => <button key={v} type="button" aria-pressed={d[k] === v} class={cx(d[k] === v && 'on')} onClick={() => setD({ ...d, [k]: d[k] === v ? '' : v })}>{art(v)}<small>{l}</small></button>)}</div>
      <div class="row-btns">{me.pro ? <><button type="button" class="btn primary" disabled={busy || same} onClick={() => wear(Object.fromEntries(KINDS.map(([x]) => [x, d[x] || ''])), 'You are wearing it')}>{!same ? 'Wear this' : KINDS.some(([x]) => d[x]) ? 'You are wearing this' : 'Choose a style'}</button><button type="button" class="btn ghost" disabled={busy} onClick={() => { const o = { ...d }; for (const [x] of KINDS) if (x in o && (x === 'bub' || x === 'badge' || Object.hasOwn(PRO_DECO[x], o[x]))) o[x] = ''; setD(o); }}>Take it off</button></> : <button type="button" class="btn primary" onClick={onNeed}>Get Pro to wear it</button>}</div></div></section>;
}

const rows = (c) => [
  ['Messages, calls, groups, stories', 'Yes', 'Yes'], ['Files of any size, device to device', 'Yes', 'Yes'], ['Pro styles that friends see', 'No', '28 styles'], ['Member badge', 'No', 'Choose from 8'],
  ['Videos kept in the chat', 'up to ' + mb(c.free.video), 'up to ' + mb(c.pro.video)], ['Files kept in the chat', 'up to ' + mb(c.free.file), 'up to ' + mb(c.pro.file)], ['Stories stay for', '24 hours', 'up to 3 days'],
  ['Fix a sent message for', '24 hours', '7 days'], ['Bio', '150 letters', '400 letters'], ['Links on your profile', '1', '6'], ['Planned messages', '100', '500'], ['Pro wallpapers', 'No', String(PROW.length)],
];
const STATE = { waiting: 'Waiting for the owner', paid: 'Confirmed', declined: 'Not found' };

export function ProPage() {
  const P = useLoad(() => api.pro(), []), [m, setM] = useState(12), [note, setNote] = useState(''), [gift, setGift] = useState(false), [to, setTo] = useState(''), [busy, setBusy] = useState(false), [went, setWent] = useState(false), plans = useRef(); useBus('me', P.reload);
  if (P.error) return <ErrorBox error={P.error} retry={P.reload} />; if (!P.data) return <Spinner />;
  const p = P.data, boss = p.owner, plan = p.plans.find((x) => x.months === m), show = () => plans.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const run = async (f, say) => { setBusy(true); try { await f(); say && toast(say); P.reload(); } catch (e) { toast(e.message, 'error'); } setBusy(false); };
  const d = left(), title = boss ? 'You own Cench Pro' : p.active ? (p.onTrial ? 'Your free trial is on' : d <= 3 ? 'Your Pro ends in ' + plural(d, 'day') : 'Good to have you, ' + app.me.name.split(' ')[0]) : 'Look like nobody else';
  return <div class="pro-p"><PageHead title="Cench Pro" />
    <section class="pro-h"><div><h2>{title}</h2><p>{boss ? 'Every Pro feature is on for you. Set the price and confirm payments in your dashboard.' : p.active ? 'Active until ' + fullDate(p.until) + '. Pick your styles below.' : 'Moving frames, names and messages that all your friends can see. Chat, calls and groups stay free for everyone.'}</p>
      <div class="row-btns">{boss ? <button type="button" class="btn primary" onClick={() => go('#/admin')}>Set the price</button> : p.canTry ? <button type="button" class="btn primary" disabled={busy} onClick={() => run(() => api.tryPro())}>Try it free for {plural(p.trial, 'day')}</button> : p.on && <button type="button" class="btn primary" onClick={show}>{p.active ? 'Add more time' : 'See the plans'}</button>}{p.canTry && <button type="button" class="btn ghost" onClick={show}>See the plans</button>}</div>{p.canTry && <small>No payment, and nothing renews by itself.</small>}</div>
      <MemberCard u={app.me} on={p.active} until={p.until} boss={boss} /></section>
    <Wardrobe key={app.me.pro ? 'on' : 'off'} onNeed={() => (p.on ? show() : toast('The owner has not opened Pro yet.'))} />
    <section class="card pro-tb"><h2>Free and Pro, side by side</h2><table><thead><tr><th scope="col">What you get</th><th scope="col">Free</th><th scope="col">Pro</th></tr></thead><tbody>{rows(p.caps).map(([a, f, x]) => <tr key={a}><th scope="row">{a}</th>{[f, x].map((v, i) => <td key={i} class={cx(v === 'No' && 'no')}>{v === 'Yes' ? <span role="img" aria-label="Yes"><I n="check" s={18} /></span> : v}</td>)}</tr>)}</tbody></table></section>
    <div ref={plans} class="pro-an" />
    {boss ? null : !p.on ? <section class="card"><h2>Not open yet</h2><p class="muted">The owner has not opened Pro. Try the styles on, and check again later.</p></section>
      : p.waiting ? <section class="card pro-st"><h2>Your payment is being checked</h2><ol><li class="ok"><I n="check" s={16} /><span>You sent {money(p.waiting.amount, p.waiting.currency)} for {plural(p.waiting.months, 'month')}{p.waiting.for && ' for @' + p.waiting.for}</span></li><li class="now"><i /><span>The owner looks for it in their account</span></li><li><i /><span>Pro switches on by itself, and you get a message</span></li></ol><button type="button" class="btn ghost sm" disabled={busy} onClick={() => run(() => api.stopAskPro(), 'Request removed')}>I did not pay. Remove this request</button></section>
      : <section class="card pro-buy"><h2>{p.active ? 'Add more time' : 'Choose your time'}</h2>
        <div class="plans" role="radiogroup" aria-label="How long">{p.plans.map((x) => <button key={x.months} type="button" role="radio" aria-checked={m === x.months} class={cx('plan', m === x.months && 'on')} onClick={() => setM(x.months)}><b>{x.months === 12 ? '1 year' : plural(x.months, 'month')}</b><strong>{Number(x.price).toLocaleString()}<small> {p.currency}</small></strong>{x.save > 0 ? <em>You save {x.save}%</em> : <span>{x.months > 1 ? money(Math.round(x.price / x.months), p.currency) + ' a month' : 'Pay once'}</span>}</button>)}</div>
        <label class="switch-row"><span>This is a gift for a friend</span><input type="checkbox" class="switch" checked={gift} onChange={(e) => setGift(e.target.checked)} /></label>{gift && <input class="fld" value={to} placeholder="Their username" aria-label="Their username" autocapitalize="none" onInput={(e) => setTo(e.target.value)} />}
        <ol class="pro-s"><li>Send <b>{money(plan.price, p.currency)}</b> to the owner:{p.phone && <PayByPhone p={p} amount={plan.price} onPay={() => setWent(true)} />}{p.how && <blockquote>{p.how}<button type="button" class="btn ghost sm" onClick={() => copyText(p.how, 'Copied')}><I n="copy" s={15} /> Copy</button></blockquote>}</li><li class={cx(went && 'pro-now')}>After paying, write the name or number you paid from:<input class="fld" maxLength={120} value={note} onInput={(e) => setNote(e.target.value)} aria-label="Name or number you paid from" placeholder="For example: 078..., Keza" /></li></ol>
        <button type="button" class="btn primary block" disabled={busy || !note.trim() || (gift && !to.trim())} onClick={() => run(async () => { await api.askPro({ months: m, note, username: gift ? to : undefined }); setNote(''); setTo(''); }, 'Sent to the owner')}>I have paid</button>
        <p class="hint">Blue Cench never asks for your PIN or card number. Pro ends on its day and never renews by itself.</p></section>}
    {!boss && p.history.length > 0 && <section class="card"><h2>Your payments</h2>{p.history.map((x) => <div class="pro-hy" key={x.id}><span><b>{money(x.amount, x.currency)}</b><small>{plural(x.months, 'month')}{x.for && ', gift for @' + x.for}, {day(x.at)}</small></span><span class={'chip st-' + x.status}>{STATE[x.status]}</span></div>)}</section>}</div>;
}

// Shown once at the moment Pro switches on.
openers.proWelcome = () => openOverlay(({ close }) => <Dialog title="Welcome to Pro" close={close} footer={<button type="button" class="btn primary block" onClick={() => { close(); go('#/pro'); }}>Choose my style</button>}><div class="pro-wel"><Fx k="confetti" burst /><MemberCard u={app.me} on until={app.me.proUntil} /><p>Your card is ready. Now pick a frame, a name and a message style.</p></div></Dialog>, { label: 'Welcome to Pro' });
export function ProWatch() { const was = useRef(app.me?.pro); useBus('me', () => { const now = !!app.me?.pro; if (now && !was.current && app.me.role !== 'founder') openers.proWelcome(); was.current = now; }); return null; }
