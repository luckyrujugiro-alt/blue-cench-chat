// Every sound is made on the spot with Web Audio, so there are no sound files to load or license.
let ctx = null;
export function audioCtx() { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch {} return ctx; }
addEventListener('pointerdown', audioCtx, { once: true, capture: true });
function note(f, at, len, vol = 0.12, type = 'sine', to = null) {
  const c = audioCtx(); if (!c || c.state !== 'running') return null;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + 0.02);
  return o;
}
export const TONES = { chime: () => { note(784, 0, 0.35); note(1175, 0.09, 0.5); }, pop: () => note(420, 0, 0.12, 0.2, 'sine', 900), drop: () => { note(990, 0, 0.18, 0.12, 'triangle', 495); note(660, 0.12, 0.3, 0.1, 'triangle'); }, off: () => {} };
export function ringer(kind) { // incoming: a warm repeating figure. outgoing: the slow line tone.
  let on = true, live = [];
  const loop = () => {
    if (!on) return;
    live = kind === 'in' ? [[659, 0], [784, 0.16], [988, 0.32], [784, 0.56], [988, 0.72]].map(([f, t]) => note(f, t, 0.42, 0.16, 'triangle')) : [note(425, 0, 1, 0.06)];
    if (kind === 'in' && navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate([300, 150, 300]); } catch {}
    timer = setTimeout(loop, kind === 'in' ? 2000 : 3500);
  };
  let timer = 0; loop();
  return () => { on = false; clearTimeout(timer); for (const o of live) try { o?.stop(); } catch {} if (kind === 'in' && navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate(0); } catch {} };
}
export const endTone = () => { note(480, 0, 0.18, 0.1); note(360, 0.2, 0.3, 0.1); };
