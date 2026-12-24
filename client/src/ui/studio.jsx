// The Design studio: every look choice with a live preview.
import { useState, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, saveMe } from '../api.js';
import { app, bus, useBus, toast, openOverlay, openers, lookNow, setLook, setPref, pref, FONTS, fontCss, getThemePref, setThemePref } from '../state.js';
import { SHADES, SCENES, BUBS, FACES, RADII, SIZES, SPACES, TICKS, TYPES, BTNS, MOVES, FRAMES, NAMES, PAGES, LOOKS, DEF, worn, shadeOf, toCode, fromCode } from '../lib/look.js';
import { cx, Avatar, Verified, Mood, nm, PageHead, copyText } from './common.jsx';
import { Dialog } from './overlays.jsx';
import { EmojiPicker } from './emoji.jsx';
import { TypingPill } from './typing.jsx';
import { WALLS, PROW } from './walls.js';
import { TickArt } from './tick.jsx';

const past = [];
const change = (o) => { past.push(lookNow()); if (past.length > 40) past.shift(); setLook({ ...lookNow(), ...o }); };
const any = (o) => { const k = Object.keys(o); return k[(Math.random() * k.length) | 0]; };
const Pick = ({ k, list, L, cls, draw }) => <div class={'st-g ' + (cls || '')} role="radiogroup">{Object.entries(list).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={L[k] === v} aria-label={draw ? String(Array.isArray(l) ? l[0] : l) : undefined} title={Array.isArray(l) ? l[0] : l} class={cx(L[k] === v && 'on')} onClick={() => change({ [k]: v })}>{draw ? draw(v, l) : l}</button>)}</div>;
const Card = ({ title, children }) => <section class="card set st-c"><h2>{title}</h2>{children}</section>;

function Preview({ L }) {
  const me = app.me || { name: 'You', username: 'you' }, pal = { name: 'Keza', username: 'keza' };
  return <div class={cx('st-p m-thread', L.wall)} aria-label="Preview"><div class="t-in">
    <div class="bub theirs first last"><span class="bub-av"><Avatar user={pal} size={40} /></span><div class="bub-col"><div class="bub-in"><span class="bub-t">Do you like the new look?</span><span class="bub-x">09:41</span></div></div></div>
    <div class="bub mine first last"><div class="bub-col"><div class="bub-in"><span class="bub-t">I made it myself.</span><span class="bub-x">09:42<TickArt s="read" /></span></div></div><span class="bub-av me"><Avatar user={me} size={40} /></span></div>
    <TypingPill users={[pal]} /></div><div class="st-pb"><button type="button" class="btn primary sm" tabIndex={-1}>Button</button><button type="button" class="btn ghost sm" tabIndex={-1}>Button</button></div></div>;
}
function Deco() {
  const [me, setMe] = useState(app.me), d = me.deco || {}, [t, setT] = useState(d.mood?.t || '');
  const set = async (o, say) => { try { app.me = await api.updateProfile({ deco: o }); saveMe(); setMe(app.me); bus.emit('me'); if (say) toast(say); } catch (e) { toast(e.message, 'error'); } };
  const row = (k, list, draw) => <div class={'st-g ' + (k === 'frame' ? 'faces2' : 'names')}>{[['', 'None'], ...Object.entries(list)].map(([v, l]) => <button key={v} type="button" class={cx((d[k] || '') === v && 'on')} aria-pressed={(d[k] || '') === v} aria-label={l} title={l} onClick={() => set({ [k]: v })}>{draw(v, l)}</button>)}</div>;
  const face = () => openOverlay(({ close }) => <Dialog title="Your mood" close={close}><EmojiPicker onPick={(e) => { close(); set({ mood: { e, t } }, 'Mood shared'); }} /></Dialog>, { label: 'Your mood' });
  return <><Card title="What others see"><p class="muted">Saved in your account, so everyone sees it.</p>
    <div class={cx('st-me', worn(me, 'page') && 'pg-c pc-' + worn(me, 'page'))}><Avatar user={me} size={92} /><b class={nm(me)}>{me.name}</b>{me.verified && <Verified k={me.verified} />}<Mood u={me} />{d.mood?.t && <small>{d.mood.t}</small>}</div>
    <div class="lbl">Frame around your picture</div>{row('frame', FRAMES, (v) => <Avatar user={{ ...me, deco: { frame: v } }} size={52} />)}
    <div class="lbl">Style of your name</div>{row('name', NAMES, (v, l) => <span class={v ? 'nm nm-' + v : ''}>{l}</span>)}
    <div class="lbl">Colour of your profile</div>{row('page', PAGES, (v, l) => <span class={cx('st-sw', v && 'pg-c pc-' + v)}>{l}</span>)}
    <a class="btn ghost" href="#/pro"><I n="crown" s={17} /> {me.pro ? 'Your Pro styles' : 'Try on the Pro styles'}</a>
    <div class="lbl">Mood</div><div class="row st-mood"><button type="button" class="btn ghost" onClick={face}>{d.mood?.e || '🙂'} Choose</button><input class="fld" maxLength={40} placeholder="A few words, like: at school" aria-label="Mood text" value={t} onInput={(e) => setT(e.target.value)} onBlur={() => d.mood && t !== d.mood.t && set({ mood: { e: d.mood.e, t } }, 'Mood shared')} />{d.mood && <button type="button" class="btn ghost" onClick={() => { setT(''); set({ mood: null }); }}>Clear</button>}</div></Card></>;
}
export function Studio({ online = true }) {
  const [, r] = useState(0), L = lookNow(), code = useRef(); useBus('look', () => r((x) => x + 1)); useBus('theme', () => r((x) => x + 1));
  const surprise = () => { const o = {}; for (const [k, l] of [['shade', SHADES], ['scene', SCENES], ['bub', BUBS], ['face', FACES], ['rad', RADII], ['tick', TICKS], ['typ', TYPES], ['btn', BTNS]]) o[k] = any(l); o.wall = WALLS[(Math.random() * WALLS.length) | 0]; change(o); };
  const use = () => { const o = fromCode(code.current.value); if (!o) return toast('That is not a look code. It starts with CENCH-', 'error'); change({ ...DEF, ...o }); code.current.value = ''; toast('Look applied'); };
  return <div class="settings studio"><PageHead title="Design studio" />
    <div class="st-top"><Preview L={L} /><div class="row-btns"><button type="button" class="btn primary" onClick={surprise}><I n="spark" s={18} /> Surprise me</button><button type="button" class="btn ghost" disabled={!past.length} onClick={() => { const p = past.pop(); if (p) setLook(p); r((x) => x + 1); }}>Undo</button><button type="button" class="btn ghost" onClick={() => change({ ...DEF })}>Reset</button></div></div>
    <Card title="Ready-made looks"><div class="st-looks">{Object.entries(LOOKS).map(([k, [l, o]]) => { const x = { ...DEF, ...o }, on = Object.keys(DEF).every((q) => L[q] === x[q]), [a, b] = shadeOf(x.shade); return <button key={k} type="button" class={cx('st-look', on && 'on')} aria-pressed={on} onClick={() => change(x)}><span class={x.wall} style={{ '--k': a, '--k2': b }}><i style={{ background: `linear-gradient(120deg,${a},${b})` }} /></span><b style={{ fontFamily: fontCss(x.font) }}>{l}</b></button>; })}</div></Card>
    <Card title="Colour"><Pick k="shade" list={SHADES} L={L} cls="shades" draw={(v, l) => <i style={{ background: `linear-gradient(135deg,${l[1]},${l[2]})` }} />} /><label class="switch-row"><span>Your own colour<small class="muted">Pale colours are darkened where words sit on them, so text stays easy to read.</small></span><input type="color" class="st-col" aria-label="Your own colour" value={shadeOf(L.shade)[0]} onChange={(e) => change({ shade: e.target.value })} /></label>
      <div class="lbl">Light or dark</div><div class="seg-tabs" role="radiogroup">{[['dark', 'Dark'], ['light', 'Light'], ['system', 'Device'], ['clock', 'Day and night']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={getThemePref() === v} class={cx('tab', getThemePref() === v && 'on')} onClick={() => setThemePref(v)}>{l}</button>)}</div></Card>
    <Card title="Behind the app"><Pick k="scene" list={SCENES} L={L} cls="scenes" draw={(v, l) => <><span class={'scene mini sc-' + v} /><b>{l}</b></>} /></Card>
    <Card title="Chats"><div class="lbl">Message shape</div><Pick k="bub" list={BUBS} L={L} cls="names" /><div class="lbl">Wallpaper</div><div class="walls">{[...WALLS, ...PROW].map((w) => { const no = PROW.includes(w) && !app.me?.pro; return <button key={w} type="button" class={cx('wall', w, L.wall === w && 'on')} aria-label={'Wallpaper ' + w.slice(1) + (no ? ', with Pro' : '')} aria-pressed={L.wall === w} onClick={() => (no ? (location.hash = '#/pro') : change({ wall: w }))}>{no && <I n="crown" s={18} />}</button>; })}</div><div class="lbl">Read marks</div><Pick k="tick" list={TICKS} L={L} cls="names" /><div class="lbl">Typing</div><Pick k="typ" list={TYPES} L={L} cls="names" /></Card>
    <Card title="Shapes and words"><div class="lbl">Pictures</div><Pick k="face" list={FACES} L={L} cls="names" /><div class="lbl">Corners</div><Pick k="rad" list={RADII} L={L} cls="names" /><div class="lbl">Buttons</div><Pick k="btn" list={BTNS} L={L} cls="names" /><div class="lbl">Text size</div><Pick k="size" list={SIZES} L={L} cls="names" /><div class="lbl">Space</div><Pick k="space" list={SPACES} L={L} cls="names" /><div class="lbl">Movement</div><Pick k="move" list={MOVES} L={L} cls="names" />
      <div class="lbl">Font</div><div class="font-r">{Object.entries(FONTS).map(([k, [l]]) => <button key={k} type="button" class={cx(L.font === k && 'on')} aria-pressed={L.font === k} style={{ fontFamily: fontCss(k) }} onClick={() => change({ font: k })}>{l}</button>)}</div>
      <div class="lbl">Snow and festive lights</div><div class="seg-tabs">{[['auto', 'In December'], ['on', 'Always'], ['off', 'Never']].map(([v, l]) => <button key={v} type="button" aria-pressed={pref('festive', 'auto') === v} class={cx('tab', pref('festive', 'auto') === v && 'on')} onClick={() => setPref('festive', v)}>{l}</button>)}</div></Card>
    {online && <Deco />}
    <Card title="Share your look"><p class="muted">Send this code to a friend. They paste it here and get the same look.</p><div class="row st-code"><code>{toCode(L)}</code><button type="button" class="btn ghost" onClick={() => copyText(toCode(L), 'Look code copied')}><I n="copy" s={16} /> Copy</button></div><div class="row st-code"><input ref={code} class="fld" placeholder="CENCH-" aria-label="Look code" autocapitalize="none" /><button type="button" class="btn primary" onClick={use}>Use this look</button></div></Card>
  </div>;
}
openers.studio = () => { location.hash = '#/studio'; };
