// The call engine. Sound and picture travel directly between devices (WebRTC, encrypted by the browser).
// Everyone in a call connects to everyone else. The device with the smaller id makes the offer, so two
// devices never offer at the same moment. If a path breaks, the same side restarts the connection.
import { api, wsSend } from './api.js';
import { app, bus, toast } from './state.js';
import { ringer, endTone, audioCtx } from './lib/sound.js';
import { mediaProblem } from './ui/voice.jsx';

const me = (() => { try { let p = sessionStorage.getItem('bc.peer'); if (!p) sessionStorage.setItem('bc.peer', (p = crypto.getRandomValues(new Uint32Array(3)).join('').slice(0, 24))); return p; } catch { return Math.random().toString(36).slice(2); } })();
export const C = { cur: null, ring: null, ended: null }; // cur: the call I am in. ring: a call that is ringing here.
const changed = () => bus.emit('callstate');
let stopRing = null, since = 0;
const quiet = () => { if (stopRing) stopRing(); stopRing = null; };

const V = (face) => ({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: face });
const A = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
async function getMedia(video, face = 'user') {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error(mediaProblem(null, video ? 'camera and microphone' : 'microphone'));
  try { return await navigator.mediaDevices.getUserMedia({ audio: A, video: video && V(face) }); } catch (e) {
    if (!video) throw new Error(mediaProblem(e));
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: A }); toast(mediaProblem(e, 'camera'), 'error'); return s; } catch (e2) { throw new Error(mediaProblem(e2)); }
  }
}
function session(video, stream) {
  const s = { id: null, info: null, stream, peers: new Map(), mic: true, cam: video && stream.getVideoTracks().length > 0, face: 'user', at: Date.now(), quality: null, relay: false, sink: '', min: false };
  s.video = s.cam;
  return s;
}
export async function startCall({ convId, userId, kind, title, user }) {
  if (C.cur) { toast('You are already in a call.', 'error'); return; }
  audioCtx();
  C.ended = null;
  C.cur = { ...session(false, new MediaStream()), wait: true, title, user, kind, peers: new Map() }; changed();
  let stream;
  try { stream = await getMedia(kind === 'video'); } catch (e) { C.cur = null; changed(); toast(e.message, 'error'); return; }
  if (!C.cur) { stream.getTracks().forEach((t) => t.stop()); return; } // hung up while the browser was asking
  C.cur = Object.assign(session(kind === 'video', stream), { title, user, kind });
  await enter(() => api.startCall({ convId, userId, kind, peer: me, cam: C.cur.cam }));
}
export async function answer(video) {
  const r = C.ring; if (!r) return;
  quiet(); audioCtx(); if (C.cur) await hangup();
  C.ring = null; C.ended = null; C.cur = { ...session(false, new MediaStream()), wait: true, info: r, kind: r.kind }; changed();
  let stream;
  try { stream = await getMedia(video); } catch (e) { C.cur = null; changed(); toast(e.message, 'error'); api.declineCall({ id: r.id }).catch(() => {}); return; }
  if (!C.cur) { stream.getTracks().forEach((t) => t.stop()); return; }
  C.cur = Object.assign(session(video, stream), { info: r, kind: r.kind });
  await enter(() => api.joinCall({ id: r.id, peer: me, mic: true, cam: C.cur.cam }));
}
export async function joinExisting(call) { if (C.cur) return toast('You are already in a call.', 'error'); C.ring = { ...call, parties: call.parties || [] }; await answer(call.kind === 'video'); }
async function enter(rpc) {
  const s = C.cur;
  try {
    s.ice = await api.ice();
    const info = await rpc();
    if (C.cur !== s) { api.leaveCall({ id: info.id, peer: me }).catch(() => {}); return; }
    s.id = info.id; state(info);
    for (const e of s.early || []) bus.emit('evt', e);
    s.ping = setInterval(ping, 10000); s.stats = setInterval(stats, 2000);
    navigator.wakeLock?.request('screen').then((l) => { s.lock = l; }, () => {});
  } catch (e) { if (C.cur === s) { close(s); C.cur = null; changed(); toast(e.message, 'error'); } }
}
async function ping() {
  const s = C.cur; if (!s) return;
  try { const r = await api.callPing({ id: s.id, peer: me, full: true }); if (C.cur !== s) return; if (r.call) state(r.call); if (!r.ok && C.cur === s && r.call && !r.call.endedAt) rejoin(); } catch {}
}
async function rejoin() { const s = C.cur; if (!s?.id) return; try { state(await api.joinCall({ id: s.id, peer: me, mic: s.mic, cam: s.cam })); } catch (e) { if (e.code === 'not_found' && C.cur === s) over(s, 'ended'); } }

export async function decline() { const r = C.ring; quiet(); C.ring = null; changed(); if (r) api.declineCall({ id: r.id }).catch(() => {}); }
export async function hangup() {
  const s = C.cur; if (!s) return;
  over(s, 'you');
  if (s.id) await api.leaveCall({ id: s.id, peer: me }).catch(() => {});
}
function over(s, why) {
  close(s); quiet(); if (why !== 'you') endTone();
  C.cur = null;
  const e = { why, info: s.info, title: s.title, user: s.user, dur: s.info?.answeredAt ? Date.now() - s.info.answeredAt : 0 };
  C.ended = e; setTimeout(() => { if (C.ended === e) { C.ended = null; changed(); } }, why === 'you' ? 900 : 2600);
  changed();
}
function close(s) { clearInterval(s.ping); clearInterval(s.stats); for (const p of s.peers.values()) p.drop?.(); s.peers.clear(); s.stream.getTracks().forEach((t) => t.stop()); s.lock?.release?.().catch(() => {}); }

// ---------- what the server says about a call ----------
function state(c) {
  const s = C.cur, mine = c.parties.find((p) => p.user.id === app.me.id);
  if (s && (s.id === c.id || (s.wait && s.info?.id === c.id))) {
    if (c.endedAt) return over(s, c.status);
    if (mine && mine.state === 'joined' && mine.peer !== me && s.id) { over(s, 'moved'); return; } // answered on another device
    if (s.wait) return;
    const first = !s.info?.answeredAt && c.answeredAt;
    s.info = c;
    if (first) { quiet(); s.t0 = Date.now(); }
    if (!c.answeredAt && c.by?.id === app.me.id && !stopRing) stopRing = ringer('out');
    const here = new Map(c.parties.filter((p) => p.state === 'joined' && p.user.id !== app.me.id && p.peer).map((p) => [p.peer, p.user.id]));
    for (const [id, p] of s.peers) if (!here.has(id)) { p.drop(); s.peers.delete(id); }
    for (const [id, uid] of here) if (!s.peers.has(id)) s.peers.set(id, connect(s, id, uid));
    return changed();
  }
  if (c.endedAt || !mine || mine.state !== 'ringing') { if (C.ring?.id === c.id) { quiet(); C.ring = null; changed(); } return; }
  if (c.by?.id !== app.me.id) {
    const fresh = C.ring?.id !== c.id;
    C.ring = c;
    if (fresh) { quiet(); if (!C.cur) stopRing = ringer('in'); bus.emit('ringing', c); }
    changed();
  }
}
export async function syncCalls() {
  if (!app.me) return;
  try {
    const r = await api.activeCalls();
    if (C.ring && !r.items.some((c) => c.id === C.ring.id)) { quiet(); C.ring = null; changed(); }
    for (const c of r.items) state(c);
    if (C.cur?.id) ping();
  } catch {}
}

// ---------- one connection to one other device ----------
function connect(s, id, uid) {
  const p = { id, uid, stream: new MediaStream(), state: 'connecting', lead: me < id, pend: [], got: false, loss: 0 };
  let dead = false, timer = 0, tries = 0;
  const pc = (p.pc = new RTCPeerConnection({ ...s.ice, bundlePolicy: 'max-bundle' }));
  const send = (data) => wsSend({ t: 'sig', call: s.id, to: uid, peer: id, from: me, data });
  const mic = () => s.stream.getAudioTracks()[0] || null, cam = () => s.stream.getVideoTracks()[0] || null;
  const tune = async (sn) => { try { const n = s.peers.size, prm = sn.getParameters(); if (!prm.encodings?.length) return; prm.encodings[0].maxBitrate = n > 2 ? 350000 : n > 1 ? 600000 : 1500000; prm.degradationPreference = 'balanced'; await sn.setParameters(prm); } catch {} };
  p.setCam = async (t) => { if (p.vs) { await p.vs.replaceTrack(t).catch(() => {}); if (t) tune(p.vs); } };
  p.setMic = (t) => p.as && p.as.replaceTrack(t).catch(() => {});
  async function offer(restart) {
    if (dead) return;
    try {
      if (!p.as) { p.as = pc.addTransceiver(mic() || 'audio', { direction: 'sendrecv' }).sender; p.vs = pc.addTransceiver(cam() || 'video', { direction: 'sendrecv' }).sender; tune(p.vs); }
      if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({ type: 'rollback' });
      await pc.setLocalDescription(await pc.createOffer({ iceRestart: !!restart }));
      send({ sdp: pc.localDescription });
      clearTimeout(timer); timer = setTimeout(() => { if (pc.signalingState === 'have-local-offer' && tries++ < 12) offer(tries > 1); }, 4000); // no answer: ask again
    } catch (e) { console.warn('call offer', e); }
  }
  p.signal = async (d) => {
    if (dead) return;
    try {
      if (d.again) { if (p.lead) offer(true); return; }
      if (d.ice !== undefined) { if (p.got) await pc.addIceCandidate(d.ice || undefined).catch(() => {}); else p.pend.push(d.ice); return; }
      if (!d.sdp) return;
      if (d.sdp.type === 'answer' && pc.signalingState !== 'have-local-offer') return;
      await pc.setRemoteDescription(d.sdp); p.got = true;
      if (d.sdp.type === 'offer') {
        const [at, vt] = pc.getTransceivers();
        at.direction = vt.direction = 'sendrecv'; p.as = at.sender; p.vs = vt.sender;
        await p.as.replaceTrack(mic()); await p.vs.replaceTrack(cam()); tune(p.vs);
        await pc.setLocalDescription(await pc.createAnswer()); send({ sdp: pc.localDescription });
      } else { clearTimeout(timer); tries = 0; }
      for (const i of p.pend.splice(0)) await pc.addIceCandidate(i || undefined).catch(() => {});
    } catch (e) { console.warn('call signal', e); }
  };
  p.restart = () => { if (dead) return; if (p.lead) offer(true); else send({ again: 1 }); };
  pc.onicecandidate = (e) => send({ ice: e.candidate ? e.candidate.toJSON() : null });
  pc.ontrack = (e) => { if (!p.stream.getTracks().includes(e.track)) p.stream.addTrack(e.track); changed(); };
  let heal = 0;
  pc.onconnectionstatechange = () => {
    if (dead) return;
    const st = pc.connectionState; p.state = st === 'connected' ? 'on' : ['disconnected', 'failed'].includes(st) ? 'lost' : 'connecting';
    clearInterval(heal);
    if (p.state === 'on') { p.ever = true; since ||= Date.now(); }
    if (st === 'failed') p.restart();
    if (p.state === 'lost') heal = setInterval(p.restart, 5000);
    changed();
  };
  p.drop = () => { dead = true; clearTimeout(timer); clearInterval(heal); pc.onconnectionstatechange = pc.onicecandidate = pc.ontrack = null; pc.close(); };
  if (p.lead) offer();
  else timer = setTimeout(() => { if (!p.got) send({ again: 1 }); }, 3000);
  return p;
}
bus.on('evt', (e) => {
  if (e.t === 'call') state(e.call);
  if (e.t === 'sig' && C.cur && e.call === (C.cur.id || C.cur.info?.id) && e.peer === me) { let p = C.cur.peers.get(e.from); if (!p) { if (!C.cur.ice || !C.cur.id) { (C.cur.early ||= []).push(e); return; } C.cur.peers.set(e.from, (p = connect(C.cur, e.from, e.uid))); } p.signal(e.data); }
});
bus.on('hello', () => { syncCalls(); if (C.cur) for (const p of C.cur.peers.values()) if (p.state !== 'on') p.restart(); });
bus.on('loggedout', () => { if (C.cur) { close(C.cur); C.cur = null; } quiet(); C.ring = null; changed(); });
addEventListener('online', () => { if (C.cur) for (const p of C.cur.peers.values()) p.restart(); });
addEventListener('pagehide', () => { const s = C.cur; if (s?.id) fetch('/rpc/leaveCall', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-blue-cench': '1' }, body: JSON.stringify({ id: s.id, peer: me }) }).catch(() => {}); });

// Connection quality from what WebRTC measures: delay, lost packets, and whether a relay carries the call.
async function stats() {
  const s = C.cur; if (!s) return;
  let worst = null, relay = false;
  for (const p of s.peers.values()) {
    if (p.state !== 'on') continue;
    let rtt = null, lost = 0, got = 0;
    const r = await p.pc.getStats(), by = new Map(); r.forEach((x) => by.set(x.id, x));
    r.forEach((x) => { if (x.type === 'transport' && x.selectedCandidatePairId) { const c = by.get(x.selectedCandidatePairId); if (c) { rtt = c.currentRoundTripTime ?? null; if (by.get(c.localCandidateId)?.candidateType === 'relay' || by.get(c.remoteCandidateId)?.candidateType === 'relay') relay = true; } } if (x.type === 'inbound-rtp') { lost += x.packetsLost || 0; got += x.packetsReceived || 0; } });
    const dl = lost - (p.pl || 0), dg = got - (p.pg || 0); p.pl = lost; p.pg = got; p.loss = dl + dg > 0 ? Math.max(0, dl / (dl + dg)) : 0;
    const q = (rtt ?? 0) > 0.6 || p.loss > 0.1 ? 1 : (rtt ?? 0) > 0.3 || p.loss > 0.03 ? 2 : 3;
    p.quality = q; if (worst == null || q < worst.q) worst = { q, rtt, loss: p.loss };
  }
  s.quality = worst; s.relay = relay; changed();
}

// ---------- buttons ----------
const announce = () => { const s = C.cur; if (s?.id) api.callMedia({ id: s.id, mic: s.mic, cam: s.cam }).catch(() => {}); changed(); };
export function toggleMic() { const s = C.cur; if (!s) return; s.mic = !s.mic; s.stream.getAudioTracks().forEach((t) => { t.enabled = s.mic; }); announce(); }
export async function toggleCam() {
  const s = C.cur; if (!s || s.camBusy) return;
  s.camBusy = true;
  try {
    if (s.cam) { s.cam = false; for (const t of s.stream.getVideoTracks()) { s.stream.removeTrack(t); t.stop(); } for (const p of s.peers.values()) p.setCam(null); }
    else { const v = await navigator.mediaDevices.getUserMedia({ video: V(s.face) }).catch((e) => { throw new Error(mediaProblem(e, 'camera')); }); if (C.cur !== s) { v.getTracks().forEach((t) => t.stop()); return; } const t = v.getVideoTracks()[0]; s.stream.addTrack(t); s.cam = true; for (const p of s.peers.values()) p.setCam(t); }
    announce();
  } catch (e) { toast(e.message, 'error'); } finally { s.camBusy = false; changed(); }
}
export async function flipCam() {
  const s = C.cur; if (!s?.cam || s.camBusy) return;
  s.camBusy = true; const old = s.stream.getVideoTracks()[0], face = s.face === 'user' ? 'environment' : 'user';
  try {
    old.stop(); s.stream.removeTrack(old); // phones allow only one camera at a time
    let v; try { v = await navigator.mediaDevices.getUserMedia({ video: { ...V(face), facingMode: { exact: face } } }); s.face = face; } catch { v = await navigator.mediaDevices.getUserMedia({ video: V(s.face) }); toast('This device has only one camera.'); }
    const t = v.getVideoTracks()[0]; s.stream.addTrack(t); for (const p of s.peers.values()) p.setCam(t);
  } catch (e) { s.cam = false; for (const p of s.peers.values()) p.setCam(null); announce(); toast(mediaProblem(e, 'camera'), 'error'); } finally { s.camBusy = false; changed(); }
}
export const setSink = (id) => { if (C.cur) { C.cur.sink = id; changed(); } };
export const setMin = (v) => { if (C.cur) { C.cur.min = v; changed(); } };
