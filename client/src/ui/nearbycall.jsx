// Voice and video calls between two devices on the same Wi-Fi or hotspot. The offline link carries the setup, the sound goes directly.
import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { bus, useBus, toast } from '../state.js';
import { cx, Avatar } from './common.jsx';
import { mediaProblem, mmss } from './voice.jsx';
import { nearby, hasNative } from '../nearby/host.js';
import { TONES } from '../lib/sound.js';

export function CallCard() {
  const [c, setC] = useState(null), [, t] = useState(0), r = useRef({}).current, them = useRef(), mine = useRef();
  const up = () => t((x) => x + 1), say = (m) => r.n.tell(r.peer, { t: 'c', m });
  useEffect(() => { if (hasNative()) nearby().then((n) => { r.n = n; }); }, []);
  useEffect(() => { if (!c) return; const i = setInterval(() => { up(); if (r.st === 'ring' || r.st === 'dial') { TONES.pop(); if (Date.now() - r.t0 > 40000) end(true, 'No answer'); } }, 1000); return () => clearInterval(i); }, [!!c]);
  useEffect(() => { if (them.current && r.remote && them.current.srcObject !== r.remote) them.current.srcObject = r.remote; if (mine.current && r.local && mine.current.srcObject !== r.local) mine.current.srcObject = r.local; });
  function set(st) { r.st = st; setC({ st }); up(); }
  function end(tell, why) { if (!r.peer) return; if (tell) say({ k: 'end' }); r.pc?.close(); for (const x of r.local?.getTracks() || []) x.stop(); Object.assign(r, { peer: null, pc: null, local: null, remote: null, offer: null, ice: [], st: '', since: 0, off: false, novid: false }); setC(null); if (why) toast(why); }
  async function media(kind) { r.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: kind === 'video' ? { width: { ideal: 960 }, facingMode: 'user' } : false }); }
  function pc() {
    const p = (r.pc = new RTCPeerConnection({ iceServers: [] })); r.remote = new MediaStream();
    for (const x of r.local.getTracks()) p.addTrack(x, r.local);
    p.ontrack = (e) => { r.remote.addTrack(e.track); up(); }; p.onicecandidate = (e) => e.candidate && say({ k: 'ice', c: e.candidate.toJSON() });
    p.onconnectionstatechange = () => { if (p !== r.pc) return; if (p.connectionState === 'connected') { r.since ||= Date.now(); set('on'); } if (p.connectionState === 'failed') end(true, 'The call was lost. Both devices need the same Wi-Fi or hotspot.'); }; return p;
  }
  useBus('nbdial', async ({ peer, kind }) => { if (r.peer) return; Object.assign(r, { peer, kind, t0: Date.now(), ice: [], out: true }); set('dial'); try { await media(kind); const p = pc(); await p.setLocalDescription(await p.createOffer()); say({ k: 'offer', video: kind === 'video', sdp: p.localDescription.sdp }); } catch (e) { toast(e.name ? mediaProblem(e, kind === 'video' ? 'camera and microphone' : 'microphone') : e.message, 'error'); end(true); } });
  useBus('nbcall', async (e) => {
    const m = e.m; if (e.t === 'gone') { if (e.peer === r.peer && !r.since) end(false, 'Out of range'); return; } if (!m) return;
    if (m.k === 'offer') { if (r.peer) return r.n.tell(e.peer, { t: 'c', m: { k: 'busy' } }); Object.assign(r, { peer: e.peer, kind: m.video ? 'video' : 'audio', offer: String(m.sdp), t0: Date.now(), ice: [], out: false }); set('ring'); window.bcNative.call('notify', { title: r.n.peers[e.peer].name, text: 'is calling you nearby', call: true }).catch(() => {}); return; }
    if (e.peer !== r.peer) return;
    if (m.k === 'answer') { await r.pc.setRemoteDescription({ type: 'answer', sdp: String(m.sdp) }).catch(() => end(true, 'The call failed.')); for (const c of r.ice.splice(0)) r.pc?.addIceCandidate(c).catch(() => {}); set('join'); }
    else if (m.k === 'ice') { if (r.pc?.remoteDescription) r.pc.addIceCandidate(m.c).catch(() => {}); else r.ice.push(m.c); }
    else if (m.k === 'end') end(false, r.since ? '' : 'Call ended'); else if (m.k === 'busy') end(false, 'Busy with another call');
  });
  async function answer() { set('join'); try { await media(r.kind); const p = pc(); await p.setRemoteDescription({ type: 'offer', sdp: r.offer }); await p.setLocalDescription(await p.createAnswer()); say({ k: 'answer', sdp: p.localDescription.sdp }); for (const c of r.ice.splice(0)) p.addIceCandidate(c).catch(() => {}); } catch (e) { toast(e.name ? mediaProblem(e, 'microphone') : e.message, 'error'); end(true); } }
  if (!c || !r.peer) return null;
  const p = r.n.peers[r.peer], who = { name: p.name, username: p.id }, vid = r.kind === 'video', cam = r.remote?.getVideoTracks().some((x) => x.readyState === 'live') && r.st === 'on';
  if (r.st === 'ring') return <div class="ring-card" role="alertdialog" aria-label={p.name + ' is calling'}><Avatar user={who} size={52} /><div class="ring-t"><b>{p.name}</b><span>Nearby {vid ? 'video' : 'voice'} call</span></div><div class="ring-b"><button type="button" class="cb end" onClick={() => end(true)} aria-label="Decline"><I n="phone" /></button><button type="button" class="cb ok" onClick={answer} aria-label="Accept"><I n={vid ? 'video' : 'phone'} /></button></div></div>;
  return (
    <div class="call nb-call"><header class="call-h"><div class="call-t"><b>{p.name}</b><span>{r.st === 'on' ? mmss((Date.now() - r.since) / 1000) : r.st === 'dial' ? 'Ringing' : 'Connecting'}, no internet used</span></div></header>
      <div class="call-g"><div class={cx('ct', cam && 'cam')}><video ref={them} autoplay playsInline />{!cam && <span class={cx('ct-a', r.st !== 'on' && 'pulse')}><Avatar user={who} size={132} /></span>}</div></div>
      {vid && r.local && <div class="call-me"><video ref={mine} class="mirror" autoplay muted playsInline /></div>}
      <footer class="call-f"><button type="button" class={cx('cb', r.off && 'off')} aria-pressed={!!r.off} onClick={() => { r.off = !r.off; for (const x of r.local?.getAudioTracks() || []) x.enabled = !r.off; up(); }} aria-label={r.off ? 'Turn the microphone on' : 'Mute'}><I n="mic" /></button>{vid && <button type="button" class={cx('cb', r.novid && 'off')} aria-pressed={!!r.novid} onClick={() => { r.novid = !r.novid; for (const x of r.local?.getVideoTracks() || []) x.enabled = !r.novid; up(); }} aria-label={r.novid ? 'Turn the camera on' : 'Turn the camera off'}><I n="video" /></button>}<button type="button" class="cb end" onClick={() => end(true)} aria-label="Hang up"><I n="phone" /></button></footer></div>
  );
}
