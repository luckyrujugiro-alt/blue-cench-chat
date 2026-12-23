// Nearby: chat with devices around you over Bluetooth or Wi-Fi, without internet.
import { useState, useEffect, useRef, useLayoutEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { app, bus, useBus, useLoad, open, open as open_, openOverlay, toast, go, pref } from '../state.js';
import { cx, Avatar, Verified, FollowButton, Empty, Spinner, PageHead, copyText } from './common.jsx';
import { api } from '../api.js';
import { Dialog, confirmBox, actionSheet } from './overlays.jsx';
import { TypingPill } from './typing.jsx';
import { DropCard, FileIcon, sizeText as size } from './dropcard.jsx';
import { hold, fetchDrop } from '../drop.js';
import './camera.jsx';
import { CardBody } from './cards.jsx';
import { bigText, canSpeak, speak } from './tools.jsx';
import { siren } from '../lib/sound.js';
import { TickArt } from './tick.jsx';
import { newCard } from '../lib/newcard.js';
import { Recorder, VoicePlayer } from './voice.jsx';
import { EmojiPicker, QUICK, used } from './emoji.jsx';
import { resizeImage } from '../lib/image.js';
import { readVideo } from '../lib/video.js';
import { Rich, plain } from '../lib/rich.jsx';
import { timeAgo, clock, dayLabel } from '../lib/format.js';
import { nearby, hasNative } from '../nearby/host.js';
import { b64, MAXFILE } from '../nearby/engine.js';

const err = (e) => toast(e.message || 'That did not work.', 'error');
const face = (x) => ({ name: x.name, username: x.id, avatar: x.face || null });
const urls = new WeakMap(), url = (b) => { let u = urls.get(b); if (!u) urls.set(b, (u = URL.createObjectURL(b))); return u; };
const VIA = { bt: 'Bluetooth', wifi: 'Wi-Fi', direct: 'direct Wi-Fi' };

// ---------- in a normal browser ----------
function Explain() {
  const A = useLoad(() => fetch('/apps.json').then((r) => r.json()), []), items = A.data?.items || [], inApp = /BlueCenchApp/.test(navigator.userAgent), ios = /iPhone|iPad/.test(navigator.userAgent);
  const IC = { android: 'Android', windows: 'Windows', linux: 'Linux', mac: 'Mac' };
  return (
    <div class="card nb-x"><span class="nb-sig" aria-hidden="true"><i /><i /><i /><b><I n="bt" s={34} /></b></span><h1>Chat without internet</h1>
      <p>Nearby connects two devices directly, over Bluetooth or the same Wi-Fi or hotspot. Send messages, photos, files and voice notes, talk in groups, and call each other on Wi-Fi.</p>
      {inApp ? <a class="btn primary" href="bluecench://nearby">Open Nearby</a> : ios ? <><p class="notice">Apple does not let iPhone browsers talk to devices nearby, so this needs the Blue Cench iPhone app. It is installed from a computer, and the page below says how. Everything else works right here in the browser.</p><a class="btn primary" href="https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest" target="_blank" rel="noopener noreferrer">iPhone app</a></> : <><p class="muted">Browsers are not allowed to do this, so it needs the Blue Cench app.</p>
        {!A.data && !A.error ? <Spinner /> : items.length ? <div class="nb-dl">{items.map((x) => <a key={x.file} class="rcard" href={'/apps/' + encodeURIComponent(x.file)} download><I n={x.os === 'android' ? 'device' : 'download'} s={22} /><span><b>{IC[x.os]}</b><small class="muted">{size(x.size)}</small></span></a>)}</div> : <p class="notice">The apps are not on this server yet. Ask the person who runs it to put them in the folder called apps.</p>}</>}
    </div>
  );
}

// ---------- the list ----------
function NameForm({ n }) {
  const [v, setV] = useState(n.me.name || '');
  return <form class="card form nb-x" onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; await n.setName(v); app.nbName = 1; await n.start().catch(err); bus.emit('nb'); }}><h1>What should people nearby call you?</h1><input class="fld" maxLength={40} value={v} onInput={(e) => setV(e.target.value)} placeholder="Your name" aria-label="Your name" /><button type="submit" class="btn primary" disabled={!v.trim()}>Start</button><p class="muted small">Devices around you see this name while Nearby is on.</p></form>;
}
const wake = async (n, on) => { n.wanted = on; try { localStorage.setItem('bc.nearby', on ? 'on' : 'off'); } catch {} await (on ? n.start() : n.stop()).catch(err); bus.emit('nb'); };
async function look(n) { try { const p = await window.bcNative.call('perms'); if (p.bluetooth === 'prompt' || p.bluetooth === 'denied') await window.bcNative.call('ask', { what: 'bluetooth' }); if (!n.on) await wake(n, true); await n.scan(); if (window.bcNative.platform === 'mac') await new Promise((r) => setTimeout(r, 3000)); } catch (e) { err(e); } }
// Tap a face to see who it is.
function person(n, p, openChat) {
  openOverlay(({ close }) => {
    const U = useLoad(() => (p.user && app.me && app.online ? api.user({ username: p.user }).catch(() => null) : Promise.resolve(null)), []), u = U.data, l = n.live(p.id), go2 = (f) => { close(); f(); };
    return <Dialog title="Nearby" close={close}><div class="near-p"><span class="pos"><Avatar user={face(p)} size={120} />{l && <i class="on-dot" />}</span><h2>{p.name}{u?.verified && <Verified k={u.verified} />}</h2><p class="muted">{p.user ? '@' + p.user + ', ' : ''}{l ? 'in range, ' + VIA[l.via] : 'not in range'}</p>{u && <p>{u.bio}</p>}
      <div class="row-btns">{p.state === 'friend' ? <button type="button" class="btn primary" onClick={() => go2(() => openChat(p.id))}>Chat offline</button> : <button type="button" class="btn primary" disabled={p.state === 'asked'} onClick={() => { n.ask(p.id); go2(() => p.state === 'friend' && openChat(p.id)); }}>{p.state === 'wants' ? 'Accept' : p.state === 'asked' ? 'Asked' : 'Ask to chat'}</button>}{u && u.relation !== 'self' && <FollowButton user={u} relation={u.relation} />}{u && <button type="button" class="btn ghost" onClick={() => go2(() => go('#/u/' + u.username))}>Open profile</button>}</div></div></Dialog>;
  }, { label: 'Nearby' });
}
const Radar = ({ n, list, onOpen }) => list.length > 0 && <div class="radar"><i /><i /><i /><span class="radar-me"><I n="bt" s={20} /></span>{list.slice(0, 8).map((p, i) => { const a = (i / Math.min(8, list.length)) * 6.283 - 1.1, r = 33 + (i % 2) * 9; return <button key={p.id} type="button" style={{ left: 50 + Math.cos(a) * r + '%', top: 50 + Math.sin(a) * r + '%' }} onClick={() => person(n, p, onOpen)} aria-label={p.name + ', nearby'}><Avatar user={face(p)} size={46} /><b>{p.name.split(' ')[0]}</b></button>; })}</div>;
function List({ n, active, open }) {
  const s = n.state, P = Object.values(n.peers), friends = P.filter((p) => p.state === 'friend'), wants = P.filter((p) => p.state === 'wants'), chats = [...friends, ...Object.values(n.groups)].sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || (b.at || 0) - (a.at || 0));
  const near = P.filter((p) => ['new', 'asked'].includes(p.state) && n.live(p.id)), known = new Set(P.map((p) => p.bt).filter(Boolean)), linked = new Set([...n.links.values()].map((l) => l.addr));
  const found = [...n.found.values()].filter((f) => f.via === 'bt' && !known.has(f.addr) && !linked.has(f.addr) && Date.now() - f.at < 3e5), [busy, setBusy] = useState('');
  const connect = async (f) => { setBusy(f.addr); try { await n.connect(f.addr); } catch (e) { toast(f.name + ' did not answer. Open Nearby in Blue Cench on that device, and pair both devices in the Bluetooth settings if they ask.', 'error'); } setBusy(''); };
  return (
    <aside class="m-list">
      <header class="m-head"><h1>Nearby</h1><button type="button" class="ibtn" aria-label="Offline tools" onClick={() => open_('deviceTools', { sos: () => help(n) })}><I n="bolt" s={20} /></button><button type="button" class="ibtn" aria-label="New nearby group" onClick={() => group(n)}><I n="users" s={20} /></button><button type="button" class="ibtn" aria-label="Nearby settings" onClick={() => settings(n)}><I n="sliders" s={20} /></button></header>
      <div class="nb-st"><span class={cx('nb-dot', n.on && 'on')} /><span>{n.on ? <>Visible as <b>{n.me.name}</b><small class="muted">{[s.wifi && 'Wi-Fi', s.bt && 'Bluetooth'].filter(Boolean).join(' and ') || 'Turn on Bluetooth or Wi-Fi'}{s.bt === false && s.note && '. ' + s.note}</small></> : <>Nearby is off<small class="muted">Nobody can find this device</small></>}</span><input type="checkbox" class="switch" checked={!!n.on} aria-label="Nearby on or off" onChange={(e) => wake(n, e.target.checked)} /></div>
      <div class="convs">
        <button type="button" class="btn primary block nb-find" disabled={n.scanning} onClick={() => look(n)}><I n={n.scanning ? 'wifi' : 'search'} s={18} /> {n.scanning ? 'Looking around' : 'Look for devices'}</button>
        <Radar n={n} list={P.filter((p) => p.state !== 'blocked' && n.live(p.id))} onOpen={open} />
        {wants.length > 0 && <><h2 class="sect">Requests</h2>{wants.map((p) => <div class="urow nb-r" key={p.id}><Avatar user={face(p)} size={44} /><span class="urow-t"><b>{p.name}</b><span class="muted">wants to chat</span></span><span class="end row"><button type="button" class="btn primary sm" onClick={() => { n.ask(p.id); open(p.id); }}>Accept</button><button type="button" class="btn ghost sm" onClick={() => n.decline(p.id)}>Not now</button></span></div>)}</>}
        {(near.length > 0 || found.length > 0) && <><h2 class="sect">Around you</h2>
          {near.map((p) => <div class="urow nb-r" key={p.id}><Avatar user={face(p)} size={44} /><span class="urow-t"><b>{p.name}</b><span class="muted">{VIA[n.live(p.id).via]}</span></span><button type="button" class={cx('btn sm end', p.state === 'new' ? 'primary' : 'ghost')} disabled={p.state === 'asked'} onClick={() => n.ask(p.id)}>{p.state === 'asked' ? 'Asked' : 'Ask to chat'}</button></div>)}
          {found.map((f) => <div class="urow nb-r" key={f.addr}><span class="tag-ic sm"><I n="bt" s={18} /></span><span class="urow-t"><b>{f.name || 'Unknown device'}</b><span class="muted">{f.paired ? 'Paired' : 'Bluetooth device'}</span></span><button type="button" class="btn ghost sm end" disabled={!!busy} onClick={() => connect(f)}>{busy === f.addr ? 'Connecting' : 'Connect'}</button></div>)}</>}
        {['windows', 'linux', 'mac'].includes(window.bcNative.platform) && [...n.servers.values()].filter((x) => Date.now() - x.at < 20000).map((x) => <div class="urow nb-r" key={x.url}><span class="tag-ic sm"><I n="wifi" s={18} /></span><span class="urow-t"><b>{x.name}</b><span class="muted">Another Blue Cench on this Wi-Fi</span></span><button type="button" class="btn ghost sm end" onClick={() => window.bcNative.call('openServer', { url: x.url }).catch(err)}>Open</button></div>)}
        <h2 class="sect">Chats</h2>
        {chats.map((c) => { const l = n.peers[c.id] && n.live(c.id); return <button type="button" key={c.id} class={cx('conv', active === c.id && 'on', c.unread > 0 && 'unread')} onClick={() => open(c.id)}><span class="pos">{c.id === 'all' ? <span class="tag-ic"><I n="wifi" s={21} /></span> : <Avatar user={face(c)} size={48} />}{l && <i class="on-dot" role="img" aria-label="In range" />}</span><span class="conv-t"><b>{c.name}</b><span class="conv-p">{plain(c.last || (c.id === 'all' ? 'An open room for everyone around' : l ? 'In range' : 'Say hello'))}</span></span><span class="conv-r">{c.at > 0 && <time>{timeAgo(c.at)}</time>}<span class="conv-i">{c.star && <I n="star" s={14} fill />}{c.unread > 0 && <i class="num">{c.unread}</i>}</span></span></button>; })}
        {!friends.length && <p class="muted nb-tip">Open Nearby on another phone or computer with the Blue Cench app. {window.bcNative.platform === 'ios' ? 'Be on the same Wi-Fi or hotspot. Two iPhones only need Wi-Fi switched on. Keep Blue Cench open on the screen, because Apple pauses apps in the background.' : 'Be on the same Wi-Fi or hotspot, or turn on Bluetooth and press Look for devices. iPhones and Macs need the same Wi-Fi or hotspot.'}</p>}
      </div>
    </aside>
  );
}
function settings(n) {
  openOverlay(({ close }) => {
    const [v, setV] = useState(n.me.name), [, t] = useState(0), bad = Object.values(n.peers).filter((p) => p.state === 'blocked');
    return <Dialog title="Nearby settings" close={close}><form class="form" onSubmit={async (e) => { e.preventDefault(); await n.setName(v); if (n.on) { await n.stop(); await n.start(); } toast('Saved'); close(); }}><label class="lbl" for="nb-n">Name shown to devices nearby</label><input id="nb-n" class="fld" maxLength={40} value={v} onInput={(e) => setV(e.target.value)} /><button type="submit" class="btn primary" disabled={!v.trim()}>Save</button></form>
      <h3 class="sect">How private is this?</h3><p class="muted">Chats go straight between the two devices, encrypted, and are stored only on them. Devices around you can see your name, username and picture while Nearby is on. Everyone in range can read the open room called Everyone nearby.</p>
      {bad.length > 0 && <><h3 class="sect">Blocked</h3>{bad.map((p) => <div class="urow" key={p.id}><b>{p.name}</b><button type="button" class="btn ghost sm end" onClick={() => { n.block(p.id, false); t((x) => x + 1); }}>Unblock</button></div>)}</>}</Dialog>;
  }, { label: 'Nearby settings' });
}
function pick(n, title, ok, done, skip = []) {
  openOverlay(({ close }) => {
    const [name, setName] = useState(''), [sel, setSel] = useState([]), P = Object.values(n.peers).filter((p) => p.state === 'friend' && !skip.includes(p.id));
    return <Dialog title={title} close={close} footer={<button type="button" class="btn primary block" disabled={ok === 'Create' ? !name.trim() : !sel.length} onClick={() => { close(); done(name, sel); }}>{ok}</button>}>{ok === 'Create' && <><label class="lbl" for="ng-n">Group name</label><input id="ng-n" class="fld" maxLength={60} value={name} onInput={(e) => setName(e.target.value)} data-autofocus /><div class="lbl">Members in range</div></>}{P.map((p) => { const l = n.live(p.id); return <label class="urow pickc" key={p.id}><Avatar user={face(p)} size={42} /><span class="urow-t"><b>{p.name}</b>{!l && <span class="muted">Not in range now</span>}</span><input type="checkbox" disabled={!l} checked={sel.includes(p.id)} onChange={() => setSel((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))} /></label>; })}{!P.length && <p class="muted pad">Chat with someone nearby first, then add them.</p>}</Dialog>;
  }, { label: title });
}
const group = (n) => pick(n, 'New nearby group', 'Create', async (name, ids) => { const g = await n.newGroup(name, ids); bus.emit('nbopen', g.id); });

// ---------- one chat ----------
function Msg({ m, n, chat, isGroup }) {
  const menu = () => openOverlay(({ close }) => { const it = (l, i, f, d) => <button type="button" class={cx('sheet-i', d && 'danger')} onClick={() => { close(); f(); }}><I n={i} s={20} /><span>{l}</span></button>; return <div class="dlg sheet">{!isGroup && <div class="qr">{QUICK.map((e) => <button key={e} type="button" onClick={() => { used(e); close(); n.react(chat, m.id, e); }} aria-label={'React ' + e}>{e}</button>)}</div>}{!isGroup && it('Reply', 'reply', () => bus.emit('nbreply', m))}{m.x && it('Copy text', 'copy', () => copyText(plain(m.x), 'Copied'))}{m.x && it('Show very big', 'expand', () => bigText(plain(m.x)))}{m.x && canSpeak() && it('Read aloud', 'speaker', () => speak(m.x))}{m.blob && it('Save to this device', 'download', () => save(m))}{m.mine && !isGroup && it('Delete for both', 'trash', () => n.remove(chat, m.id, true), true)}{it('Delete for me', 'trash', () => n.remove(chat, m.id), true)}<button type="button" class="sheet-i cancel" onClick={() => close()}>Cancel</button></div>; }, { label: 'Message options' });
  const t = useRef(0), press = { onContextMenu: (e) => { e.preventDefault(); menu(); }, onTouchStart: () => { t.current = setTimeout(menu, 480); }, onTouchEnd: () => clearTimeout(t.current), onTouchMove: () => clearTimeout(t.current) };
  if (m.gone) return <div class="bub theirs"><div class="bub-in gone"><I n="slash" s={14} /> Message deleted</div></div>;
  const rich = ['image', 'video'].includes(m.k), rx = [m.rx?.me, m.rx?.them].filter(Boolean), ratio = m.f?.w ? { aspectRatio: Math.min(1.9, Math.max(0.6, m.f.w / m.f.h)) } : undefined, part = m.part != null && m.part < 1;
  return (
    <div class={cx('bub last', m.mine ? 'mine' : 'theirs', rich && 'rich', m.k === 'card' && 'is-card', m.k === 'sos' && 'is-sos', m.st === 'wait' && 'temp')}><div class="bub-col"><div class="bub-in" {...press}>
      {isGroup && !m.mine && <span class="bub-n">{m.by}</span>}
      {m.re && <span class="bub-r"><b>{m.re.mine ? 'You' : n.peers[chat]?.name}</b><span>{m.re.x || 'Message'}</span></span>}
      {part && !m.blob ? <span class="nb-get">Receiving {m.f.name || 'a file'}, {Math.round(m.part * 100)}%</span> : m.k === 'image' ? <button type="button" class="bub-pic" style={ratio} onClick={() => view(m)} aria-label="Open photo"><img src={url(m.blob)} alt="Photo" /></button> : m.k === 'video' ? <span class="bub-pic" style={ratio}><video src={url(m.blob)} controls playsInline preload="metadata" /></span> : m.k === 'voice' ? <VoicePlayer src={url(m.blob)} dur={m.f.dur} peaks={m.f.peaks} id={m.id} /> : m.k === 'drop' ? <DropCard id={m.id} f={m.f} mine={m.mine} who={n.peers[chat]?.name} start={() => { const l = n.live(chat); if (!l) return toast('They are not in range.', 'error'); if (l.via !== 'wifi') return toast('Large files need the same Wi-Fi or hotspot. Turn on the hotspot of one device and connect the other.', 'error'); if (window.bcNative.platform === 'ios') return toast('The iPhone app cannot save files this big yet. Get it on a computer or an Android phone.', 'error'); fetchDrop(m.id, m.f, (d) => n.tell(chat, { t: 'd', id: m.id, m: d }), () => ({ iceServers: [] })); }} /> : m.k === 'file' ? <button type="button" class="bub-file" onClick={() => save(m)}><FileIcon name={m.f.name} /><span><b>{m.f.name}</b><small>{size(m.f.size)}</small></span><I n="download" s={18} /></button> : null}
      {m.k === 'sos' && <b class="sos-t"><I n="horn" s={18} /> Call for help</b>}
      {m.c && <CardBody d={m.c} me={n.me.id} name={(u) => (u === n.me.id ? 'You' : n.peers[chat]?.name || m.by || 'Someone')} act={(v) => n.play(chat, m.id, v).catch(err)} />}
      {m.x && <span class="bub-t"><Rich text={m.x} fmt /></span>}
      <span class="bub-x">{part && m.mine && Math.round(m.part * 100) + '%  '}{m.hop > 1 && m.hop + ' steps  '}{clock(m.at)}{m.mine && !isGroup && <TickArt s={m.st} />}</span>
    </div>{rx.length > 0 && <div class="rx">{[...new Set(rx)].map((e) => <button type="button" key={e} onClick={() => m.rx.me === e && n.react(chat, m.id, e)}>{e}</button>)}</div>}</div></div>
  );
}
async function save(m) { const name = m.f?.name || { image: 'photo.jpg', voice: 'voice.m4a', video: 'video.mp4' }[m.k] || 'file'; if (['android', 'ios'].includes(window.bcNative.platform)) { try { await window.bcNative.call('save', { name, mime: m.f?.mime || m.blob.type, data: b64(new Uint8Array(await m.blob.arrayBuffer())) }); window.bcNative.platform === 'android' && toast('Saved in Downloads'); } catch (e) { err(e); } return; } const a = document.createElement('a'); a.href = url(m.blob); a.download = name; a.click(); }
const view = (m) => openOverlay(({ close }) => <div class="lb" onClick={(e) => e.target === e.currentTarget && close()}><div class="lb-t"><span>{dayLabel(m.at)} {clock(m.at)}</span><button type="button" class="ibtn" onClick={() => save(m)} aria-label="Save"><I n="download" /></button><button type="button" class="ibtn" onClick={() => close()} aria-label="Close"><I n="x" /></button></div><img src={url(m.blob)} alt="" /></div>, { kind: 'full', label: 'Photo' });

function Chat({ n, id, back }) {
  const c = n.peers[id] || n.groups[id], isGroup = !!n.groups[id], link = !isGroup && n.live(id), [ms, setMs] = useState(null), [text, setText] = useState(''), [rec, setRec] = useState(false), [emo, setEmo] = useState(false), [re, setRe] = useState(null), sc = useRef(), file = useRef(), typed = useRef(0), ta = useRef();
  const load = () => n.msgs(id).then((x) => setMs([...x]));
  useEffect(() => { load(); n.read(id); }, []); useBus('nb', load); useBus('nbreply', (m) => { setRe(m); ta.current?.focus(); });
  useEffect(() => { const f = () => document.visibilityState === 'visible' && n.read(id); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const coming = n.incoming(id), typing = Date.now() - (n.typing[id] || 0) < 4000;
  useLayoutEffect(() => { if (sc.current) sc.current.scrollTop = sc.current.scrollHeight; }, [ms?.length, coming.length, typing, !!ms]);
  const send = (o) => { n.send(id, { ...o, re: re ? { x: re.x || re.k, mine: !!re.mine } : undefined }).catch(err); setRe(null); };
  const submit = (e) => { e?.preventDefault(); const t = text.trim(); if (!t) return; setText(''); setEmo(false); send({ x: t }); };
  async function files(list) { for (const f of [...list].slice(0, 10)) try { if (f.size > (link?.via === 'bt' ? MAXFILE : 25e6)) { if (isGroup) throw new Error('Send big files to one person, not to a group.'); const m = await n.send(id, { k: 'drop', f: { name: f.name, size: f.size, mime: f.type } }); hold(m.id, f); bus.emit('nb'); continue; } if (/^image\/(?!svg|gif)/.test(f.type)) { const r = await resizeImage(f, isGroup ? 800 : 1600, isGroup ? 0.6 : 0.82); send({ k: 'image', blob: r.blob, f: { w: r.w, h: r.h, name: f.name.replace(/\.\w+$/, '') + '.jpg' } }); } else if (/^video\/(mp4|webm)/.test(f.type)) { const v = await readVideo(f).catch(() => null); send({ k: v ? 'video' : 'file', blob: f, f: { name: f.name, w: v?.w, h: v?.h, dur: v?.dur } }); } else send({ k: 'file', blob: f, f: { name: f.name } }); } catch (e) { err(e); } }
  const camera = () => open('camera', { video: !isGroup, done: (s) => files([s.file || new File([s.blob], s.kind === 'image' ? 'photo.jpg' : 'video.' + (s.blob.type.includes('mp4') ? 'mp4' : 'webm'), { type: s.blob.type })]) });
  const attach = () => actionSheet([{ label: 'Camera', icon: 'camera', onClick: camera }, { label: isGroup ? 'Photo' : 'Photo or video', icon: 'image', onClick: () => { file.current.accept = isGroup ? 'image/*' : 'image/*,video/*'; file.current.click(); } }, { label: 'Poll, list, event or game', icon: 'chart', onClick: () => open('together', { one: isGroup, send: (x) => { const c1 = newCard(n.me.id, x, isGroup ? null : id); send({ k: 'card', c: c1 }); } }) }, { label: 'Drawing', icon: 'edit', onClick: () => open('sketch', (f) => files([f])) }, !isGroup && { label: 'File of any size', icon: 'file', onClick: () => { file.current.accept = ''; file.current.click(); } }], 'Send');
  const call = (kind) => { if (!link) return toast(c.name + ' is not in range.', 'error'); if (link.via !== 'wifi') return toast('Calls need both devices on the same Wi-Fi or hotspot. Send a voice note instead.', 'error'); bus.emit('nbdial', { peer: id, kind }); };
  const more = () => actionSheet(isGroup ? [id !== 'all' && { label: 'Add people in range', icon: 'plus', onClick: () => pick(n, 'Add people', 'Add', async (_, ids) => { for (const x of ids) await n.invite(id, x); toast('Added'); }) }, { label: 'Clear messages', icon: 'trash', danger: true, onClick: () => n.clear(id) }, id !== 'all' && { label: 'Leave group', icon: 'logout', danger: true, onClick: async () => { if (await confirmBox({ title: 'Leave ' + c.name + '?', ok: 'Leave', danger: true })) { n.leave(id); back(); } } }] : [
    { label: 'Safety code', icon: 'shield', onClick: async () => { const k = await n.code(id); openOverlay(({ close }) => <Dialog title="Safety code" close={close}><p class="muted">Open this on both devices. If the numbers match, nobody is in between you and {c.name}.</p><p class="nb-code">{k}</p></Dialog>, { label: 'Safety code' }); } },
    { label: c.star ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onClick: () => n.star(id) }, { label: 'Clear messages', icon: 'trash', danger: true, onClick: () => n.clear(id) },
    { label: 'Block', icon: 'slash', danger: true, onClick: async () => { if (await confirmBox({ title: 'Block ' + c.name + '?', text: 'This device can no longer connect to yours.', ok: 'Block', danger: true })) { n.block(id); back(); } } }], c.name);
  if (!ms) return <Spinner />; let day = '';
  return (
    <section class={cx('m-thread', pref('wall', 'w10'))}>
      <header class="t-head"><button type="button" class="ibtn back" onClick={back} aria-label="Back to nearby"><I n="left" /></button>{id === 'all' ? <span class="tag-ic sm"><I n="wifi" s={19} /></span> : isGroup ? <Avatar user={face(c)} size={40} /> : <button type="button" class="av-btn" onClick={() => person(n, c, () => {})} aria-label={'About ' + c.name}><Avatar user={face(c)} size={48} /></button>}<div class="t-who"><b>{c.name}</b><span class={cx('muted small', typing && 'typing')} aria-live="polite">{isGroup ? (id === 'all' ? 'Open to everyone in range' : 'Encrypted group') + ', ' + n.links.size + ' linked now' : typing ? 'typing' : link ? 'In range, ' + VIA[link.via] : 'Out of range. Messages wait here'}</span></div>
        {!isGroup && <><button type="button" class="ibtn" onClick={() => call('audio')} aria-label="Voice call"><I n="phone" s={20} /></button><button type="button" class="ibtn" onClick={() => call('video')} aria-label="Video call"><I n="video" /></button></>}<button type="button" class="ibtn" onClick={more} aria-label="Chat options"><I n="more" /></button></header>
      <div class="t-scroll" ref={sc}><div class="t-in"><div class="t-intro">{id !== 'all' && <Avatar user={face(c)} size={84} />}<b>{c.name}</b><span class="muted">{id === 'all' ? 'Everyone in range can read this room. Messages are passed on from device to device.' : isGroup ? 'Only members can read this group. Other devices may pass messages on without reading them.' : 'Encrypted between your two devices. No internet, no server.'}</span></div>
        {ms.map((m) => { const d = dayLabel(m.at), head = d !== day && <div class="t-day" key={'d' + m.id}><span>{(day = d)}</span></div>; return <>{head}<Msg key={m.id} m={m} n={n} chat={id} isGroup={isGroup} /></>; })}{coming.map((m) => <Msg key={m.id} m={m} n={n} chat={id} />)}
        {typing && <TypingPill users={[face(c)]} />}</div></div>
      {!isGroup && c.state !== 'friend' ? <p class="t-blocked muted">{c.state === 'asked' ? 'Waiting for ' + c.name + ' to accept.' : <button type="button" class="lnk-btn" onClick={() => n.ask(id)}>Ask to chat</button>}</p> : rec ? <div class="t-form"><Recorder onClose={() => setRec(false)} onSend={(v) => send({ k: 'voice', blob: v.blob, f: { dur: v.dur, peaks: v.peaks } })} /></div> : <div class="t-comp">
        {emo && <div class="emo-pop"><EmojiPicker onPick={(e) => setText((t) => t + e)} /></div>}
        {re && <div class="t-quote"><I n="reply" s={16} /><span><b>Reply to {re.mine ? 'yourself' : c.name}</b>{plain(re.x) || 'Message'}</span><button type="button" class="ibtn sm" aria-label="Cancel" onClick={() => setRe(null)}><I n="x" s={16} /></button></div>}
        <form class="t-form" onSubmit={submit}><button type="button" class="ibtn" onClick={() => setEmo(!emo)} aria-expanded={emo} aria-label="Emoji"><I n="smile" /></button><textarea ref={ta} class="t-input" rows={1} placeholder="Type a message..." maxLength={4000} value={text} onInput={(e) => { setText(e.target.value); if (Date.now() - typed.current > 2500) { typed.current = Date.now(); n.type(id); } }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); submit(); } }} aria-label="Message" /><input ref={file} type="file" multiple hidden onChange={(e) => { files(e.target.files); e.target.value = ''; }} /><button type="button" class="ibtn" onClick={attach} aria-label="Attach"><I n="clip" s={20} /></button>{text.trim() ? <button type="submit" class="ibtn send" aria-label="Send"><I n="send" s={20} /></button> : <button type="button" class="ibtn send" onClick={() => setRec(true)} aria-label="Record a voice note"><I n="mic" /></button>}</form></div>}
    </section>
  );
}
export function NearbyApp() {
  const [n, setN] = useState(null), [, t] = useState(0), [id, setId] = useState(null), [fail, setFail] = useState(null);
  const show = (x) => { app.nbOpen = x; setId(x); bus.emit('shell'); };
  useEffect(() => { nearby().then(setN, setFail); return () => { app.nbOpen = null; bus.emit('shell'); }; }, []); useBus('nb', () => t((x) => x + 1)); useBus('nbopen', show);
  if (fail) return <Empty icon="bt" title="Nearby could not start" text={fail.message} />; if (!n) return <Spinner />; if (!n.me.name) return <NameForm n={n} />;
  const ok = id && (n.peers[id] || n.groups[id]);
  return <div class={cx('msgs', ok && 'has-thread')}><List n={n} active={id} open={show} />{ok ? <Chat key={id} n={n} id={id} back={() => show(null)} /> : <section class="m-thread"><div class="m-empty"><I n="bt" s={54} /><h3>No internet needed</h3><p class="muted">Choose someone in range, or look for devices around you.</p></div></section>}</div>;
}
export function NearbyPage() { return hasNative() ? <NearbyApp /> : <div class="nb-page"><PageHead title="Nearby" /><Explain /></div>; }

// ---------- a call for help: every device in reach sounds an alarm ----------
let lastSos = 0;
async function help(n) {
  if (Date.now() - lastSos < 30000) return toast('You called a moment ago. Wait a little.', 'error'); lastSos = Date.now();
  const at = await new Promise((ok) => { if (!navigator.geolocation || !window.isSecureContext) return ok(''); setTimeout(() => ok(''), 6000); navigator.geolocation.getCurrentPosition((p) => ok(` I am at ${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}.`), () => ok(''), { timeout: 5500 }); });
  try { if (!n.on) await wake(n, true); await n.send('all', { k: 'sos', x: 'I need help.' + at }); toast(n.links.size ? 'Sent to the devices around you' : 'No device is linked now. It goes out when one comes near, for 24 hours.'); } catch (e) { err(e); }
}
const heard = new Map();
bus.on('nbsos', ({ m, n }) => {
  if (Date.now() - m.at > 36e5 || Date.now() - (heard.get(m.sid) || 0) < 60000) return; heard.set(m.sid, Date.now()); const stop = siren(12); try { navigator.vibrate?.([600, 200, 600, 200, 600]); } catch {}
  openOverlay(({ close }) => <div class="dlg sm sos-d"><div class="dlg-b center"><I n="horn" s={46} /><h2>{m.by} calls for help</h2><p>{m.x}</p><p class="muted">{m.hop > 1 ? 'Passed on by ' + (m.hop - 1) + (m.hop === 2 ? ' device' : ' devices') : 'Very near you'}, {timeAgo(m.at)}. If someone is in danger, call the emergency number of your country.</p></div><div class="dlg-act"><button type="button" class="btn danger" onClick={() => { stop(); close(); if (location.hash !== '#/nearby') go('#/nearby'); setTimeout(() => bus.emit('nbopen', 'all'), 300); }}>Open the room</button><button type="button" class="btn ghost" onClick={() => { stop(); close(); }}>Close</button></div></div>, { label: 'Call for help', sticky: true });
  void n;
});
