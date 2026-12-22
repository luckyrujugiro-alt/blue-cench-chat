// Gifts: free animations sent in a chat. The owner can also gift the blue tick and a month of Pro.
import { useState, useEffect } from 'preact/hooks';
import { app, bus, openOverlay, openers } from '../state.js';
import { cx, Verified, Mark } from './common.jsx';
import { Dialog } from './overlays.jsx';
import { Fx } from './fx.jsx';
export const GIFTS = { rose: ['🌹', 'Rose', 'hearts'], heart: ['💙', 'Heart', 'hearts'], cake: ['🎂', 'Cake', 'confetti'], drum: ['🪘', 'Drum', 'confetti'], coffee: ['☕', 'Coffee', 'bubbles'], star: ['🌟', 'Star', 'stars'], rocket: ['🚀', 'Rocket', 'fire'], diamond: ['💎', 'Diamond', 'stars'], crown: ['👑', 'Crown', 'confetti'], present: ['🎁', 'Present', 'confetti'], tree: ['🎄', 'Christmas tree', 'snow'], lion: ['🦁', 'Lion', 'fire'], tick: ['', 'Blue tick', 'confetti'], pro: ['', '1 month of Pro', 'stars'] };
export const GiftArt = ({ k, big }) => <span class={cx('gift-a', 'ga-' + k, big && 'big')}>{k === 'tick' ? <Verified k={true} /> : k === 'pro' ? <Mark size={big ? 120 : 52} glow /> : GIFTS[k]?.[0] || '🎁'}</span>;
openers.gifts = ({ dm, send }) => openOverlay(({ close }) => {
  const [k, setK] = useState('rose'), [t, setT] = useState(''), list = Object.keys(GIFTS).filter((x) => !['tick', 'pro'].includes(x) || (dm && app.me.role === 'founder'));
  return <Dialog title="Send a gift" close={close} footer={<button type="button" class="btn primary block" onClick={() => { close(); send({ kind: 'gift', gift: k, text: t.trim() }); }}>Send {GIFTS[k][1].toLowerCase().replace('pro', 'Pro')}</button>}>
    <div class="gifts" role="radiogroup" aria-label="Gifts">{list.map((x) => <button key={x} type="button" role="radio" aria-checked={k === x} class={cx(k === x && 'on')} onClick={() => setK(x)}><GiftArt k={x} /><span>{GIFTS[x][1]}</span></button>)}</div>
    <input class="fld" maxLength={200} placeholder="Add a message (optional)" value={t} onInput={(e) => setT(e.target.value)} aria-label="Message with the gift" />
    <p class="muted small">Gifts are free. {app.me.role === 'founder' && dm ? 'Only you, the owner, can gift the tick and Pro.' : ''}</p></Dialog>;
}, { label: 'Send a gift' });
// Opens over the whole screen when a gift arrives or is tapped.
export function GiftShow() {
  const [g, setG] = useState(null);
  useEffect(() => bus.on('gift', (x) => { setG(x); clearTimeout(GiftShow.t); GiftShow.t = setTimeout(() => setG(null), 3600); }), []);
  return g ? <div class="gift-show" role="status" onClick={() => setG(null)}><Fx k={GIFTS[g.k]?.[2] || 'confetti'} burst /><GiftArt k={g.k} big /><b>{g.name} sent a gift: {GIFTS[g.k]?.[1].toLowerCase().replace('pro', 'Pro')}</b></div> : null;
}
