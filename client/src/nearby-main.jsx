// The screen the Android app opens with. It is stored inside the app, so it works with no internet at all.
import './nearby/android.js';
import './nearby/ios.js';
import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { app, bus, useBus, applyTheme, setThemePref, startRouter, nav, toast } from './state.js';
import { Mark, Word, GradientDefs, cx } from './ui/common.jsx';
import { I } from './lib/icons.jsx';
import { OverlayHost } from './ui/overlays.jsx';
import { Toasts } from './ui/toasts.jsx';
import { NearbyApp } from './ui/nearby.jsx';
import { CallCard } from './ui/nearbycall.jsx';
import { PermList } from './ui/dash.jsx';
import { nearby } from './nearby/host.js';

const list = () => { try { return JSON.parse(localStorage.getItem('bc.servers')) || []; } catch { return []; } };
function Online() {
  const [v, setV] = useState(''), [old, setOld] = useState(list()), [n, setN] = useState(null), [, t] = useState(0);
  useEffect(() => { nearby().then(setN); }, []); useBus('nb', () => t((x) => x + 1));
  const open = (u) => { u = u.trim(); if (!u) return; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; try { u = new URL(u).origin; } catch { return toast('That address is not valid.', 'error'); } const l = [u, ...old.filter((x) => x !== u)].slice(0, 6); setOld(l); localStorage.setItem('bc.servers', JSON.stringify(l)); window.bcNative.call('openServer', { url: u }).catch((e) => toast(e.message, 'error')); };
  const near = n ? [...n.servers.values()].filter((s) => Date.now() - s.at < 20000) : [];
  return <div class="nb-on"><section class="card"><h1>Blue Cench online</h1><p class="muted">Chats, calls, groups, stories and posts with everyone on your Blue Cench server.</p>
    {near.map((s) => <button type="button" class="urow-main pick" key={s.url} onClick={() => open(s.url)}><span class="perm-i"><I n="wifi" s={20} /></span><span class="urow-t"><b>{s.name || 'Blue Cench'}</b><span class="muted">On this Wi-Fi, {s.url}</span></span></button>)}
    {old.filter((u) => !near.some((s) => s.url === u)).map((u) => <button type="button" class="urow-main pick" key={u} onClick={() => open(u)}><span class="perm-i"><I n="link" s={20} /></span><span class="urow-t"><b>{u.replace(/^https?:\/\//, '')}</b><span class="muted">Used before</span></span></button>)}
    <form class="form" onSubmit={(e) => { e.preventDefault(); open(v); }}><label class="lbl" for="on-a">Server address</label><input id="on-a" class="fld" inputMode="url" autocapitalize="none" placeholder="192.168.1.20:3443" value={v} onInput={(e) => setV(e.target.value)} /><button type="submit" class="btn primary" disabled={!v.trim()}>Open</button></form></section></div>;
}
function Setup() { return <div class="nb-on"><section class="card"><h1>Permissions</h1><PermList /></section><section class="card"><h1>Appearance</h1><div class="row-btns"><button type="button" class="btn ghost" onClick={() => setThemePref('dark')}>Dark</button><button type="button" class="btn ghost" onClick={() => setThemePref('light')}>Light</button></div></section></div>; }
function Home() {
  const [tab, setTab] = useState('nearby'), [, t] = useState(0); useBus('shell', () => t((x) => x + 1));
  useEffect(() => { let seen; try { seen = localStorage.getItem('bc.perms'); localStorage.setItem('bc.perms', '1'); } catch {} if (!seen) setTab('setup'); window.bcnBack = () => { if (document.querySelector('.ovl')) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; } if (app.nbOpen) { bus.emit('nbopen', null); return true; } if (tab !== 'nearby') { setTab('nearby'); return true; } return false; }; }, [tab]);
  return <div class={cx('shell nb-shell', app.nbOpen && tab === 'nearby' && 'in-chat')}><GradientDefs /><header class="top"><span class="logo"><Mark size={30} /><span class="logo-t"><Word /></span></span></header>
    <main class="main on-msgs"><div class="cols is-msgs"><div class="page full">{tab === 'nearby' ? <NearbyApp /> : tab === 'online' ? <Online /> : <Setup />}</div></div></main>
    <nav class="tabbar" aria-label="Main">{[['nearby', 'bt', 'Nearby'], ['online', 'chat', 'Online'], ['setup', 'sliders', 'Settings']].map(([k, i, l]) => <button type="button" key={k} class={cx('tb lab', tab === k && 'on')} aria-pressed={tab === k} onClick={() => setTab(k)}><I n={i} s={23} /><span>{l}</span></button>)}</nav></div>;
}
applyTheme(); startRouter(); void nav;
render(<><Home /><CallCard /><OverlayHost /><Toasts /></>, document.getElementById('app'));
