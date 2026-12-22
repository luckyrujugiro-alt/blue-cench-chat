// A camera inside the app: take a photo or record a short video, look at it, then use it.
import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { openOverlay, openers, toast } from '../state.js';
import { cx } from './common.jsx';
import { mediaProblem, mmss } from './voice.jsx';
import { readVideo } from '../lib/video.js';
const LOOKS = { none: '', aqua: 'saturate(1.15) hue-rotate(-12deg) brightness(1.04)', noir: 'grayscale(1) contrast(1.15)', vivid: 'saturate(1.6) contrast(1.08)', warm: 'sepia(.18) saturate(1.2) brightness(1.04)', cool: 'hue-rotate(14deg) saturate(1.05)', sepia: 'sepia(.8)' };
function Camera({ close, done, video = true, label = 'Send' }) {
  const [face, setFace] = useState('user'), [err, setErr] = useState(''), [shot, setShot] = useState(null), [look, setLook] = useState('none'), [count, setCount] = useState(0), [delay, setDelay] = useState(0), [rec, setRec] = useState(0), [, tick] = useState(0);
  const v = useRef(), st = useRef(), mr = useRef(), pick = useRef(), alive = useRef(true);
  const stop = () => { st.current?.getTracks().forEach((t) => t.stop()); st.current = null; };
  async function start(f) {
    stop(); setErr('');
    try { if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Insecure' }); const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: f, width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (!alive.current) return s.getTracks().forEach((t) => t.stop()); st.current = s; if (v.current) { v.current.srcObject = s; v.current.play().catch(() => {}); } } catch (e) { setErr(mediaProblem(e, 'camera')); }
  }
  useEffect(() => { start(face); return () => { alive.current = false; if (mr.current?.state === 'recording') mr.current.stop(); stop(); }; }, []);
  useEffect(() => { if (!rec) return; const i = setInterval(() => { tick((x) => x + 1); if (Date.now() - rec > 60000) mr.current?.stop(); }, 250); return () => clearInterval(i); }, [rec]);
  const snap = () => { const e = v.current; if (!e?.videoWidth) return; const c = document.createElement('canvas'); c.width = e.videoWidth; c.height = e.videoHeight; const x = c.getContext('2d'); x.filter = LOOKS[look] || 'none'; if (face === 'user') { x.translate(c.width, 0); x.scale(-1, 1); } x.drawImage(e, 0, 0); c.toBlob((b) => b && setShot({ kind: 'image', blob: b, w: c.width, h: c.height, url: URL.createObjectURL(b) }), 'image/jpeg', 0.9); };
  const take = () => { if (!delay) return snap(); let n = delay; setCount(n); const i = setInterval(() => { if (!alive.current) return clearInterval(i); setCount(--n); if (!n) { clearInterval(i); snap(); } }, 1000); };
  async function film() {
    if (mr.current?.state === 'recording') return mr.current.stop();
    let mic = null; try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('Recording without sound. Allow the microphone to add it.'); }
    const s = new MediaStream([...st.current.getVideoTracks(), ...(mic?.getAudioTracks() || [])]), type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), parts = [];
    const m = (mr.current = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 3500000 })); m.ondataavailable = (e) => e.data.size && parts.push(e.data);
    m.onstop = async () => { mic?.getTracks().forEach((t) => t.stop()); setRec(0); if (!alive.current) return; const blob = new Blob(parts, { type: type.split(';')[0] }); try { const r = await readVideo(blob); setShot({ kind: 'video', blob, w: r.w, h: r.h, dur: r.dur, poster: r.poster, pw: r.pw, ph: r.ph, url: URL.createObjectURL(blob) }); } catch (e) { toast(e.message, 'error'); } };
    m.start(500); setRec(Date.now());
  }
  const again = () => { URL.revokeObjectURL(shot.url); setShot(null); setTimeout(() => { if (v.current && st.current) { v.current.srcObject = st.current; v.current.play().catch(() => {}); } }, 0); };
  return (
    <div class="cam">
      <header><button type="button" class="ibtn" onClick={() => close()} aria-label="Close camera"><I n="x" /></button>{!shot && !err && <><button type="button" class={cx('ibtn', delay && 'on')} onClick={() => setDelay(delay === 0 ? 3 : delay === 3 ? 10 : 0)} aria-label={'Timer: ' + (delay || 'off')}><I n="clock" s={20} />{delay > 0 && <b>{delay}</b>}</button><button type="button" class="ibtn" onClick={() => { const f = face === 'user' ? 'environment' : 'user'; setFace(f); start(f); }} aria-label="Switch camera"><I n="flip" s={20} /></button></>}</header>
      <div class="cam-v">
        {err ? <div class="cam-e"><I n="camera" s={40} /><p>{err}</p><button type="button" class="btn primary" onClick={() => pick.current.click()}>Use the camera of this device</button><input ref={pick} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files[0]; if (f) { close(); done({ kind: 'image', file: f }); } }} /></div>
          : shot ? (shot.kind === 'image' ? <img src={shot.url} alt="Your photo" /> : <video src={shot.url} controls autoplay loop playsInline />) : <video ref={v} muted playsInline autoplay class={cx(face === 'user' && 'mirror')} style={{ filter: LOOKS[look] }} aria-label="Camera" />}
        {count > 0 && <b class="cam-n">{count}</b>}{rec > 0 && <span class="cam-r"><i />{mmss((Date.now() - rec) / 1000)}</span>}
      </div>
      {!err && (shot ? <footer><button type="button" class="btn ghost" onClick={again}>Take again</button><button type="button" class="btn primary" onClick={() => { close(); done(shot); }}><I n="send" s={18} /> {label}</button></footer>
        : <footer class="cam-f"><div class="cam-l">{Object.keys(LOOKS).map((k) => <button key={k} type="button" class={cx(look === k && 'on')} disabled={rec > 0} onClick={() => setLook(k)}>{k === 'none' ? 'Normal' : k[0].toUpperCase() + k.slice(1)}</button>)}</div><div class="cam-b"><span />{!rec && <button type="button" class="shut" onClick={take} aria-label="Take photo" />}{video && window.MediaRecorder && <button type="button" class={cx('film', rec && 'on')} onClick={film} aria-label={rec ? 'Stop recording' : 'Record video'}><i /></button>}</div></footer>)}
    </div>
  );
}
openers.camera = (a) => openOverlay(({ close }) => <Camera close={close} {...a} />, { kind: 'full', label: 'Camera', sticky: true });
