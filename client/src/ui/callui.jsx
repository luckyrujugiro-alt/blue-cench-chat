import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { app, bus, useBus, useInfinite, openers, openOverlay, toast, go } from '../state.js';
import { api } from '../api.js';
import { C, startCall, answer, decline, hangup, toggleMic, toggleCam, flipCam, setSink, setMin, joinExisting } from '../calls.js';
import { cx, Avatar, Verified, PageHead, Sentinel, Empty, copyText } from './common.jsx';
import { num3 } from './auth.jsx';
import { actionSheet, Dialog } from './overlays.jsx';
import { timeAgo, clock, dayLabel } from '../lib/format.js';
import { mmss } from './voice.jsx';

openers.callUser = ({ user, kind }) => startCall({ userId: user.id, kind, user, title: user.name });
openers.callConv = ({ conv, kind }) => startCall({ convId: conv.id, kind, user: conv.user, title: conv.kind === 'group' ? conv.title : conv.user.name });
openers.joinCall = (c) => joinExisting(c);
const who = (c) => (!c ? '' : c.convKind === 'group' ? c.title : (c.parties.find((p) => p.user.id !== app.me.id)?.user || c.by || {}).name);
const face = (c) => (c?.convKind === 'group' ? { name: c.title, username: c.title, avatar: c.photo } : c?.parties.find((p) => p.user.id !== app.me.id)?.user || c?.by);

function Video({ stream, muted, mirror, sink, label }) {
  const r = useRef();
  useEffect(() => { const v = r.current; if (v.srcObject !== stream) v.srcObject = stream; const go2 = () => v.play().catch(() => {}); go2(); stream.addEventListener('addtrack', go2); return () => stream.removeEventListener('addtrack', go2); }, [stream]);
  useEffect(() => { if (sink !== undefined && r.current.setSinkId && !muted) r.current.setSinkId(sink).catch(() => toast('That speaker could not be used.', 'error')); }, [sink]);
  return <video ref={r} autoplay playsInline muted={muted} class={cx(mirror && 'mirror')} aria-label={label} />;
}
function Clock({ from }) { const [, t] = useState(0); useEffect(() => { const i = setInterval(() => t((n) => n + 1), 1000); return () => clearInterval(i); }, []); return <>{mmss((Date.now() - from) / 1000)}</>; }
function Bars({ q }) { if (!q) return null; const word = ['', 'Weak connection', 'Fair connection', 'Good connection'][q.q]; return <span class={'cq q' + q.q} title={word + (q.rtt != null ? ', delay ' + Math.round(q.rtt * 1000) + ' ms' : '') + ', loss ' + Math.round(q.loss * 100) + '%'} role="img" aria-label={word}><i /><i /><i /></span>; }

function Ringing({ c }) {
  const n = who(c), video = c.kind === 'video';
  return (
    <div class="ring-card" role="alertdialog" aria-label={'Incoming call from ' + n}>
      <Avatar user={face(c)} size={52} />
      <div class="ring-t"><b>{n}</b><span>{c.convKind === 'group' ? c.by?.name + ' is calling the group' : video ? 'Incoming video call' : 'Incoming voice call'}</span></div>
      <div class="ring-b">
        <button type="button" class="cb end" onClick={decline} aria-label="Decline"><I n="phone" s={22} /></button>
        {video && <button type="button" class="cb" onClick={() => answer(false)} aria-label="Answer without camera" title="Answer without camera"><I n="phone" s={22} /></button>}
        <button type="button" class="cb ok" onClick={() => answer(video)} aria-label={video ? 'Answer with video' : 'Answer'}><I n={video ? 'video' : 'phone'} s={22} /></button>
      </div>
    </div>
  );
}
const WHY = { ended: 'Call ended', you: 'Call ended', declined: 'Call declined', busy: 'Busy in another call', missed: 'No answer', cancelled: 'Call cancelled', moved: 'Answered on another device' };

function CallScreen({ s }) {
  const box = useRef(), c = s.info, group = c?.convKind === 'group', video = s.cam || c?.parties.some((p) => p.cam && p.user.id !== app.me.id) || s.kind === 'video';
  const others = c ? c.parties.filter((p) => p.user.id !== app.me.id && p.state === 'joined') : [];
  const lost = [...s.peers.values()].some((p) => p.state === 'lost') || (!app.online && c?.answeredAt);
  const name = c ? who(c) : s.title, joined = others.length > 0;
  const status = s.wait || !c ? 'Starting' : !c.answeredAt ? (c.by?.id === app.me.id ? 'Ringing' : 'Connecting') : lost ? 'Reconnecting' : ![...s.peers.values()].some((p) => p.ever) ? (group && !joined ? 'Waiting for others' : 'Connecting') : null;
  const [full, setFull] = useState(false);
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const pip = async () => { const v = [...box.current.querySelectorAll('.ct video')].find((x) => x.videoWidth); try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else if (v) await v.requestPictureInPicture(); else toast('Picture in picture needs the other person\u2019s camera.'); } catch { toast('This browser cannot do picture in picture.', 'error'); } };
  const speakers = async () => { const d = (await navigator.mediaDevices.enumerateDevices()).filter((x) => x.kind === 'audiooutput'); if (!d.length) return toast('This browser chooses the speaker by itself. Use the volume settings of your device.'); actionSheet(d.map((x, i) => ({ label: (x.label || 'Speaker ' + (i + 1)) + (x.deviceId === (s.sink || 'default') ? ' (in use)' : ''), icon: 'speaker', onClick: () => setSink(x.deviceId) })), 'Play sound on'); };
  const tile = (p) => { const l = [...s.peers.values()].find((x) => x.id === p.peer); return (
    <div class={cx('ct', p.cam && 'cam')} key={p.peer}>
      {l && <Video stream={l.stream} sink={s.sink || undefined} label={p.user.name} />}
      {!p.cam && <div class="ct-a"><Avatar user={p.user} size={group ? 84 : 132} /></div>}
      <span class="ct-n">{!p.mic && <I n="mic-off" s={14} />}{group && p.user.name}{!p.mic && !group && ' Muted'}{l && l.state !== 'on' && (l.ever ? ' Reconnecting' : ' Connecting')}</span>
    </div>); };
  return (
    <div class={cx('call', s.min && 'min', video && 'vid')} ref={box} role={s.min ? 'region' : 'dialog'} aria-label={'Call with ' + name}>
      <header class="call-h">
        <button type="button" class="ibtn" onClick={() => setMin(!s.min)} aria-label={s.min ? 'Open the call' : 'Make the call small'}><I n={s.min ? 'full' : 'shrink'} s={20} /></button>
        <div class="call-t"><b>{name}</b><span role="status">{status || <Clock from={s.t0 || c.answeredAt} />}{s.relay && !status && ' via relay'}</span></div>
        <Bars q={s.quality} />
      </header>
      <div class={'call-g n' + Math.max(1, others.length)}>{joined ? others.map(tile) : <div class="ct"><div class="ct-a pulse"><Avatar user={c ? face(c) : s.user || { name }} size={132} /></div></div>}</div>
      {s.cam && <div class="call-me"><Video stream={s.stream} muted mirror={s.face === 'user'} label="You" /></div>}
      <footer class="call-f">
        <button type="button" class={cx('cb', !s.mic && 'off')} onClick={toggleMic} aria-pressed={!s.mic} aria-label={s.mic ? 'Mute microphone' : 'Unmute microphone'}><I n={s.mic ? 'mic' : 'mic-off'} s={22} /></button>
        <button type="button" class={cx('cb', !s.cam && 'off')} disabled={s.wait} onClick={toggleCam} aria-pressed={!s.cam} aria-label={s.cam ? 'Turn camera off' : 'Turn camera on'}><I n={s.cam ? 'video' : 'video-off'} s={22} /></button>
        {s.cam && <button type="button" class="cb x" onClick={flipCam} aria-label="Switch camera"><I n="flip" s={20} /></button>}
        <button type="button" class="cb x" onClick={speakers} aria-label="Choose speaker"><I n="speaker" s={22} /></button>
        {video && document.pictureInPictureEnabled && <button type="button" class="cb x" onClick={pip} aria-label="Picture in picture"><I n="pip" s={20} /></button>}
        {document.fullscreenEnabled && <button type="button" class="cb x" onClick={() => (full ? document.exitFullscreen() : box.current.requestFullscreen())} aria-label={full ? 'Leave full screen' : 'Full screen'}><I n="full" s={20} /></button>}
        <button type="button" class="cb end" onClick={hangup} aria-label="End call"><I n="phone" s={24} /></button>
      </footer>
    </div>
  );
}
export function CallHost() {
  const [, t] = useState(0); const up = () => t((n) => n + 1);
  useBus('callstate', up); useBus('online', up);
  useBus('ringing', (c) => { if (document.visibilityState !== 'visible' && window.Notification?.permission === 'granted') try { const n = new Notification(who(c), { body: c.kind === 'video' ? 'Incoming video call' : 'Incoming voice call', tag: 'call:' + c.id, icon: '/icon-192.png' }); n.onclick = () => { window.focus(); n.close(); }; } catch {} });
  return (<>
    {C.cur && <CallScreen s={C.cur} />}
    {!C.cur && C.ended && <div class="call"><div class="call-end"><Avatar user={C.ended.info ? face(C.ended.info) : C.ended.user || {}} size={110} /><h2>{C.ended.info ? who(C.ended.info) : C.ended.title}</h2><p>{WHY[C.ended.why] || 'Call ended'}{C.ended.dur > 0 && ', ' + mmss(C.ended.dur / 1000)}</p></div></div>}
    {C.ring && <Ringing c={C.ring} />}
  </>);
}
export function CallRows({ small }) {
  const L = useInfinite((cur) => api.callHistory({ before: cur }), []);
  useBus('evt', (e) => e.t === 'call' && e.call.endedAt && L.refresh());
  let day = '';
  return (
    <div class="calls">
      {L.items.map((c) => {
        const d = dayLabel(c.at), missed = !c.mine && !['joined', 'left'].includes(c.state) && !c.answeredAt, u = c.convKind === 'group' ? { name: c.title, username: c.title, avatar: c.photo } : c.user || { name: 'Deleted account', username: 'deleted' };
        const line = c.mine ? (c.answeredAt ? 'Outgoing, ' + mmss((c.endedAt - c.answeredAt) / 1000) : { declined: 'Declined', busy: 'Busy' }[c.status] || 'No answer') : missed ? (c.state === 'declined' ? 'You declined' : 'Missed') : c.answeredAt ? 'Incoming, ' + mmss((c.endedAt - c.answeredAt) / 1000) : 'You declined';
        return (<>{d !== day && <h2 class="sect">{(day = d)}</h2>}
          <div class="urow" key={c.id}>
            <a class="urow-main" href={'#/messages/' + c.convId}><Avatar user={u} size={small ? 44 : 50} /><span class="urow-t"><b class="uname">{u.name}{u.verified && <Verified k={u.verified} />}</b><span class={cx('muted', missed && c.state !== 'declined' && 'miss')}>{line}, {clock(c.at)}</span></span></a>
            <button type="button" class="ibtn" onClick={() => openers.callConv({ conv: { id: c.convId, kind: c.convKind, title: c.title, user: u }, kind: c.kind })} aria-label={'Call ' + u.name + ' again'}><I n={c.kind === 'video' ? 'video' : 'phone'} s={20} /></button>
          </div></>);
      })}
      <Sentinel L={L} empty={<Empty icon="phone" title="No calls yet" text="Open a chat and tap the phone or the camera to call."><button type="button" class="btn primary" onClick={() => go('#/messages')}>Open messages</button></Empty>} />
    </div>
  );
}
export function CallsPage() {
  return <div class="calls-p"><PageHead title="Calls" right={<button type="button" class="btn ghost" onClick={() => openers.pickCall()}><I n="users" s={18} /> Call someone</button>} /><div class="calls-g"><DialPad /><section class="rcard"><header><h2>Recent</h2></header><CallRows /></section></div></div>;
}
// Type a Cench number to call or message anyone on this Blue Cench.
export function DialPad({ done }) {
  const [n, setN] = useState(''), [u, setU] = useState(null), [msg, setMsg] = useState(''), d = n.replace(/\D/g, '').slice(0, 9);
  useEffect(() => { setU(null); setMsg(''); if (d.length !== 9) return; let on = true; api.dial({ num: d }).then((x) => on && setU(x), (e) => on && setMsg(e.message)); return () => { on = false; }; }, [d]);
  const act = (f) => { done?.(); f(); }, self = u?.id === app.me.id;
  return <section class="rcard dial"><p class="dial-me">Your number <b>{num3(app.me.num)}</b><button type="button" class="ibtn sm" aria-label="Copy your number" onClick={() => copyText(app.me.num, 'Number copied')}><I n="copy" s={16} /></button></p>
    <input class="dial-n" inputMode="numeric" value={num3(d)} placeholder="000 000 000" aria-label="Cench number" onInput={(e) => setN(e.target.value)} />
    <div class="dial-u" role="status">{u ? <><Avatar user={u} size={44} /><span class="urow-t"><b class="uname">{u.name}{u.verified && <Verified k={u.verified} />}</b><span class="muted">{self ? 'This is you' : '@' + u.username}</span></span></> : <span class="muted">{msg || (d.length ? 9 - d.length + (d.length === 8 ? ' digit left' : ' digits left') : 'Type a Cench number')}</span>}</div>
    <div class="dial-k">{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" onClick={() => setN(d + k)}>{k}</button>)}<button type="button" disabled={!u || self} onClick={() => act(() => bus.emit('chat', openers.chatWith(u)))} aria-label="Message"><I n="chat" /></button><button type="button" onClick={() => setN(d + '0')}>0</button><button type="button" onClick={() => setN(d.slice(0, -1))} aria-label="Delete a digit"><I n="back" /></button></div>
    <div class="dial-c"><button type="button" class="cb ok" disabled={!u || self} onClick={() => act(() => openers.callUser({ user: u, kind: 'audio' }))} aria-label="Voice call"><I n="phone" s={24} /></button><button type="button" class="cb vid" disabled={!u || self} onClick={() => act(() => openers.callUser({ user: u, kind: 'video' }))} aria-label="Video call"><I n="video" s={24} /></button></div></section>;
}
openers.dialPad = () => openOverlay(({ close }) => <Dialog title="Cench number" close={close}><DialPad done={close} /></Dialog>, { label: 'Cench number' });
export { timeAgo, bus };
