// Cench Pro. The owner sets the price and how to pay. Nobody pays inside the app: the owner confirms each payment, then Pro switches on.
import { useState } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, useBus, useLoad, toast, go } from '../state.js';
import { cx, Mark, PageHead, Spinner, ErrorBox } from './common.jsx';
import { fullDate } from '../lib/format.js';
export const money = (n, c) => Number(n).toLocaleString() + ' ' + c;
export function ProCard() {
  const [, t] = useState(0); useBus('me', () => t((x) => x + 1)); const on = app.me.pro;
  return <section class="pro-c"><I n="crown" s={38} class="pro-i" /><b>Cench Pro <em>{on ? 'Active' : 'Premium'}</em></b><p>{on ? 'Until ' + new Date(app.me.proUntil).toLocaleDateString() : 'Unlock more features, no limits.'}</p><a class="btn primary" href="#/pro">{on ? 'See your Pro' : 'Upgrade Now'} <I n="right" s={16} /></a></section>;
}
const WHAT = [['crown', 'Pro crown', 'A crown next to your name everywhere'], ['file', 'Bigger files on the server', 'Videos up to 320 MB and files up to 200 MB stay in the chat for everyone'], ['palette', 'Pro wallpapers', 'Four extra chat wallpapers, made for Pro'], ['heart', 'You keep Blue Cench going', 'Your payment helps pay for the server']];
export function ProPage() {
  const P = useLoad(() => api.pro(), []), [m, setM] = useState(1), [note, setNote] = useState(''), [busy, setBusy] = useState(false); useBus('me', P.reload);
  if (P.error) return <ErrorBox error={P.error} retry={P.reload} />; if (!P.data) return <Spinner />; const p = P.data, boss = app.me.role === 'founder';
  const ask = async () => { setBusy(true); try { await api.askPro({ months: m, note }); toast('Sent to the owner'); P.reload(); } catch (e) { toast(e.message, 'error'); } setBusy(false); };
  return <div class="pro-p"><PageHead title="Cench Pro" /><section class="pro-hero"><Mark size={96} glow /><h2>{p.active ? 'You have Pro' : 'More room, more style'}</h2><p>{p.active ? 'Active until ' + fullDate(p.until) : 'Everything in Blue Cench stays free. Pro adds these extras.'}</p></section>
    <div class="pro-w">{WHAT.map(([i, a, b]) => <div class="rcard" key={a}><span class="perm-i"><I n={i} s={20} /></span><b>{a}</b><p class="muted">{b}</p></div>)}</div>
    {boss ? <section class="card"><h2>You are the owner</h2><p class="muted">Set the price and confirm payments in your dashboard.</p><button type="button" class="btn primary" onClick={() => go('#/admin')}>Open the dashboard</button></section>
      : !p.on ? <section class="card"><h2>Not open yet</h2><p class="muted">The owner has not opened Pro. Check again later.</p></section>
      : <section class="card"><h2>{p.active ? 'Add more time' : 'Get Pro'}</h2><div class="seg-tabs" role="radiogroup" aria-label="How long">{[1, 3, 12].map((x) => <button key={x} type="button" role="radio" aria-checked={m === x} class={cx('tab', m === x && 'on')} onClick={() => setM(x)}>{x === 1 ? '1 month' : x + ' months'}</button>)}</div>
        <p class="pro-m">{money(p.price * m, p.currency)}</p><ol class="pro-s"><li>Pay the owner like this:<blockquote>{p.how}</blockquote></li><li>Write the name or number you paid from, so the owner can find your payment.</li></ol>
        <input class="fld" maxLength={120} value={note} placeholder="Name or number you paid from" onInput={(e) => setNote(e.target.value)} aria-label="Name or number you paid from" /><button type="button" class="btn primary block" disabled={busy || !note.trim()} onClick={ask}>I have paid</button>
        {p.waiting && <p class="notice">Your request for {money(p.waiting.amount, p.waiting.currency)} is waiting for the owner to confirm.</p>}<p class="hint">Blue Cench never asks for your PIN or card number.</p></section>}</div>;
}
