// Voice notes: record, listen back, send, and play with a waveform.
import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { bus, useBus, toast } from '../state.js';
import { audioCtx } from '../lib/sound.js';
import { cx } from './common.jsx';

export const mmss = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const MAX = 600;
// AAC in MP4 plays on every phone and browser, so use it where the browser can record it.
const pickType = () => ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
export function mediaProblem(e, what = 'microphone') {
  if (!window.isSecureContext) return `The browser only allows the ${what} on a secure address. Open Blue Cench with its https:// address.`;
  if (!navigator.mediaDevices?.getUserMedia) return `This browser cannot use the ${what}.`;
  const n = e?.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return `Permission for the ${what} is off. Click the icon next to the address, allow the ${what}, then try again.`;
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return `No ${what} was found on this device.`;
  if (n === 'NotReadableError' || n === 'AbortError') return `Another program is using the ${what}. Close it and try again.`;
  return `The ${what} could not be started.`;
}
const squash = (a, n) => { if (!a.length) return Array(n).fill(4); const out = []; for (let i = 0; i < n; i++) { const p = a.slice(Math.floor((i * a.length) / n), Math.max(Math.floor((i * a.length) / n) + 1, Math.floor(((i + 1) * a.length) / n))); out.push(Math.max(...p)); } const top = Math.max(12, ...out); return out.map((x) => Math.max(4, Math.round((x / top) * 100))); };

export function Recorder({ onSend, onClose }) {
  const [st, setSt] = useState('start'), [sec, setSec] = useState(0), [bars, setBars] = useState([]), [clip, setClip] = useState(null);
  const r = useRef({ levels: [], chunks: [], send: false, t0: 0, dead: false }).current;
  useEffect(() => {
    let tick = 0;
    (async () => {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('no');
        r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (r.dead) return stop();
        const type = pickType();
        r.rec = new MediaRecorder(r.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
        r.rec.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
        r.rec.onerror = () => { toast('The recording stopped because of a problem with the microphone.', 'error'); onClose(); };
        r.rec.onstop = done;
        const c = audioCtx(), an = c && c.createAnalyser(), buf = new Uint8Array(512);
        if (an) { an.fftSize = 512; c.createMediaStreamSource(r.stream).connect(an); }
        r.rec.start(500); r.t0 = performance.now(); setSt('rec');
        tick = setInterval(() => {
          let top = 0; if (an) { an.getByteTimeDomainData(buf); for (const x of buf) top = Math.max(top, Math.abs(x - 128)); }
          r.levels.push(top); setBars(r.levels.slice(-40)); const s = (performance.now() - r.t0) / 1000; setSec(s);
          if (s >= MAX) finish(false);
        }, 80);
        r.tick = tick;
      } catch (e) { toast(mediaProblem(e), 'error'); onClose(); }
    })();
    return () => { r.dead = true; clearInterval(tick); clearInterval(r.tick); if (r.rec && r.rec.state !== 'inactive') { r.rec.onstop = null; r.rec.stop(); } stop(); if (r.url) URL.revokeObjectURL(r.url); };
  }, []);
  const stop = () => { if (r.stream) for (const t of r.stream.getTracks()) t.stop(); };
  function finish(send) { if (!r.rec || r.rec.state === 'inactive') return; r.send = send; r.dur = (performance.now() - r.t0) / 1000; clearInterval(r.tick); r.rec.stop(); }
  function done() {
    stop();
    const blob = new Blob(r.chunks, { type: (r.rec.mimeType || 'audio/webm').split(';')[0] });
    if (r.dur < 0.6 || !blob.size) { toast('That was too short. Record for at least a second.', 'error'); return onClose(); }
    const c = { blob, dur: r.dur, peaks: squash(r.levels, 48) };
    if (r.send) { onSend(c); return onClose(); }
    r.url = URL.createObjectURL(blob); setClip({ ...c, url: r.url }); setSt('review');
  }
  if (st === 'review') return (
    <div class="rec"><button type="button" class="ibtn" onClick={onClose} aria-label="Delete recording"><I n="trash" s={20} /></button>
      <VoicePlayer src={clip.url} dur={clip.dur} peaks={clip.peaks} id="review" />
      <button type="button" class="ibtn send" onClick={() => { onSend(clip); onClose(); }} aria-label="Send voice note"><I n="send" s={20} /></button></div>
  );
  return (
    <div class="rec" role="group" aria-label="Recording a voice note">
      <button type="button" class="ibtn" onClick={onClose} aria-label="Cancel recording"><I n="trash" s={20} /></button>
      <i class="rec-dot" /><time>{mmss(sec)}</time>
      <span class="rec-w" aria-hidden="true">{bars.map((b, i) => <i key={i} style={{ height: Math.max(8, Math.min(100, b * 1.6)) + '%' }} />)}</span>
      <button type="button" class="ibtn" disabled={st !== 'rec'} onClick={() => finish(false)} aria-label="Stop and listen"><I n="pause" s={20} /></button>
      <button type="button" class="ibtn send" disabled={st !== 'rec'} onClick={() => finish(true)} aria-label="Send voice note"><I n="send" s={20} /></button>
    </div>
  );
}

const RATES = [1, 1.5, 2];
let rate = 1;
export function VoicePlayer({ src, dur, peaks, id }) {
  const a = useRef(), [on, setOn] = useState(false), [t, setT] = useState(0), [sp, setSp] = useState(rate), [bad, setBad] = useState(false);
  useBus('voice-play', (x) => x !== id && a.current && a.current.pause());
  useEffect(() => { // smooth progress while playing
    if (!on) return;
    let f = 0; const step = () => { if (a.current) setT(a.current.currentTime); f = requestAnimationFrame(step); }; step();
    return () => cancelAnimationFrame(f);
  }, [on]);
  const play = async () => { const el = a.current; if (!el.paused) return el.pause(); bus.emit('voice-play', id); el.playbackRate = rate; if (dur && el.currentTime >= dur - 0.05) el.currentTime = 0; try { await el.play(); } catch (e) { if (e.name !== 'AbortError') { setBad(true); toast('This recording cannot be played on this device.', 'error'); } } };
  const seek = (e) => { const b = e.currentTarget.getBoundingClientRect(); a.current.currentTime = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * dur; setT(a.current.currentTime); };
  const step = (e) => { const d = { ArrowRight: 2, ArrowLeft: -2 }[e.key]; if (d) { e.preventDefault(); a.current.currentTime = Math.max(0, Math.min(dur, a.current.currentTime + d)); setT(a.current.currentTime); } };
  const ps = peaks && peaks.length ? peaks : Array(40).fill(30), pos = dur ? t / dur : 0;
  return (
    <div class="vp">
      <audio ref={a} src={src} preload="metadata" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setT(0); }} />
      <button type="button" class="vp-b" disabled={bad} onClick={play} aria-label={on ? 'Pause voice note' : 'Play voice note'}><I n={on ? 'pause' : 'play'} s={18} fill /></button>
      <span class="vp-w" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(t)} onPointerDown={seek} onKeyDown={step}>{ps.map((p, i) => <i key={i} class={cx((i + 0.5) / ps.length <= pos && 'on')} style={{ height: p + '%' }} />)}</span>
      <time>{mmss(on || t ? t : dur)}</time>
      <button type="button" class="vp-r" onClick={() => { rate = RATES[(RATES.indexOf(rate) + 1) % 3]; setSp(rate); if (a.current) a.current.playbackRate = rate; }} aria-label={'Speed ' + sp}>{sp}×</button>
    </div>
  );
}
