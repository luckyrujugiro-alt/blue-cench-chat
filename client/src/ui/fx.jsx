// Moving effects drawn on a canvas: for stories, gifts and the festive look. Nothing moves when the device asks for less motion.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useBus, pref } from '../state.js';
const R = Math.random, TAU = Math.PI * 2;
const KINDS = {
  snow: { n: 70, make: (w, ht) => ({ x: R() * w, y: R() * ht, r: 1 + R() * 3.2, v: 18 + R() * 38, a: R() * TAU }), step: (p, t, w, ht) => { p.y += p.v * t; p.a += t; p.x += Math.sin(p.a) * 14 * t; if (p.y > ht + 6) { p.y = -6; p.x = R() * w; } }, draw: (c, p) => { c.globalAlpha = 0.35 + p.r / 6; c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); } },
  hearts: { n: 20, e: ['❤️', '💙', '💜', '💖'], up: 1 }, fire: { n: 24, e: ['🔥', '✨'], up: 1 }, bubbles: { n: 26, up: 1, draw: (c, p) => { c.globalAlpha = 0.5; c.strokeStyle = '#bfe6ff'; c.lineWidth = 1.5; c.beginPath(); c.arc(p.x, p.y, p.s / 2, 0, TAU); c.stroke(); c.globalAlpha = 0.8; c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x - p.s / 6, p.y - p.s / 6, p.s / 12, 0, TAU); c.fill(); } },
  stars: { n: 46, make: (w, ht) => ({ x: R() * w, y: R() * ht, s: 2 + R() * 5, a: R() * TAU, v: 1 + R() * 2.500 }), step: (p, t) => { p.a += p.v * t; }, draw: (c, p) => { c.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(p.a)); c.fillStyle = '#ffe9a8'; c.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? p.s * 0.32 : p.s, b = (i * Math.PI) / 4; c.lineTo(p.x + Math.cos(b) * r, p.y + Math.sin(b) * r); } c.fill(); } },
  confetti: { n: 80, make: (w, ht) => ({ x: R() * w, y: -R() * ht, s: 5 + R() * 7, v: 70 + R() * 90, a: R() * TAU, c: ['#1f9dff', '#ffc857', '#ff4a8b', '#39e0a4', '#8a5bff'][(R() * 5) | 0] }), step: (p, t, w, ht) => { p.y += p.v * t; p.a += 4 * t; p.x += Math.sin(p.a) * 30 * t; if (p.y > ht + 10) { p.y = -10; p.x = R() * w; } }, draw: (c, p) => { c.globalAlpha = 0.95; c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.scale(1, Math.cos(p.a * 1.700)); c.fillStyle = p.c; c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); c.restore(); } },
  lights: { n: 22, make: (w, ht, i, n) => ({ i, x: ((i + 0.5) / n) * w, w, a: R() * TAU, v: 1.500 + R() * 2, c: ['#ff4a5e', '#ffd257', '#3ddc84', '#38a8ff', '#d56bff'][i % 5] }), step: (p, t) => { p.a += p.v * t; }, line: 1, draw: (c, p) => { const y = 7 + Math.abs(Math.sin((p.x / p.w) * Math.PI * 5)) * 15, g = 0.35 + 0.65 * Math.abs(Math.sin(p.a)); c.globalAlpha = 0.28 * g; c.fillStyle = p.c; c.beginPath(); c.arc(p.x, y + 8, 13, 0, TAU); c.fill(); c.globalAlpha = 0.45 + 0.55 * g; c.beginPath(); c.ellipse(p.x, y + 7, 4, 6.500, 0, 0, TAU); c.fill(); } },
};
const rise = (k) => ({ make: (w, ht) => ({ x: R() * w, y: ht + R() * ht, s: 14 + R() * 20, v: 45 + R() * 70, a: R() * TAU, e: k.e?.[(R() * k.e.length) | 0] }), step: (p, t, w, ht) => { p.y -= p.v * t; p.a += 2 * t; p.x += Math.sin(p.a) * 18 * t; if (p.y < -40) { p.y = ht + 30; p.x = R() * w; } }, draw: (c, p) => { c.globalAlpha = 0.9; c.font = p.s + 'px sans-serif'; c.fillText(p.e, p.x, p.y); }, ...k });
export function Fx({ k, burst }) {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current, still = matchMedia('(prefers-reduced-motion:reduce)').matches; let K = KINDS[k]; if (!cv || !K || (still && k !== 'lights')) return; if (K.up) K = rise(K);
    const c = cv.getContext('2d'), d = Math.min(2, devicePixelRatio || 1); let ps = [], w = 0, ht = 0, raf = 0, last = 0;
    const size = () => { const b = cv.getBoundingClientRect(); if (!b.width) return; w = b.width; ht = b.height; cv.width = w * d; cv.height = ht * d; c.setTransform(d, 0, 0, d, 0, 0); const n = Math.round(K.n * (burst ? 1.600 : 1) * (K.line ? Math.max(0.5, w / 900) : Math.min(1.500, Math.max(0.45, (w * ht) / 500000)))); ps = Array.from({ length: n }, (_, i) => K.make(w, ht, i, n)); };
    const go = (t) => { raf = requestAnimationFrame(go); if (document.hidden || t - last < 30) return; const dt = Math.min(0.06, (t - last) / 1000); last = t; c.clearRect(0, 0, w, ht); if (K.line) { c.globalAlpha = 0.5; c.strokeStyle = '#1c3a2a'; c.lineWidth = 1.500; c.beginPath(); for (let x = 0; x <= w; x += 6) c.lineTo(x, 7 + Math.abs(Math.sin((x / w) * Math.PI * 5)) * 15); c.stroke(); } for (const p of ps) { if (!still) K.step(p, dt, w, ht); K.draw(c, p); } };
    size(); const o = new ResizeObserver(size); o.observe(cv); raf = requestAnimationFrame(go);
    return () => { cancelAnimationFrame(raf); o.disconnect(); };
  }, [k]);
  return <canvas ref={ref} class="fx" aria-hidden="true" />;
}
// The festive look: on by itself in December, and always a choice in Settings.
export const festive = () => { const p = pref('festive', 'auto'); return p === 'on' || (p === 'auto' && new Date().getMonth() === 11); };
export function Festive() { const [, t] = useState(0); useBus('look', () => t((x) => x + 1)); return festive() ? <><div class="fest-l"><Fx k="lights" /></div><div class="fest-s"><Fx k="snow" /></div></> : null; }
// The flowing blue light behind the app.
export function Ribbons() {
  return <svg class="ribbons" viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="rb1" x1="0" x2="1"><stop offset="0" stop-color="#0a2bff" stop-opacity="0" /><stop offset=".5" stop-color="#1450ff" /><stop offset="1" stop-color="#25b5ff" /></linearGradient><linearGradient id="rb2" x1="0" x2="1"><stop offset="0" stop-color="#0d3dff" stop-opacity=".9" /><stop offset="1" stop-color="#0a1cff" stop-opacity="0" /></linearGradient></defs>
    <g class="rb-soft" fill="none"><path d="M1040 90C1190 60 1290-40 1480-30S1660 40 1720-20" stroke="url(#rb1)" stroke-width="74" /><path d="M1000 830C1180 760 1300 640 1460 640S1640 520 1720 380" stroke="url(#rb1)" stroke-width="80" /><path d="M-40 560C70 520 150 640 260 560S300 300 420 260" stroke="url(#rb2)" stroke-width="58" /><path d="M-40 760C120 900 380 960 640 930" stroke="url(#rb2)" stroke-width="44" /></g>
    <g class="rb-line" fill="none"><path d="M1040 90C1190 60 1290-40 1480-30S1660 40 1720-20" stroke="url(#rb1)" /><path d="M1060 110C1200 90 1330 0 1490 10S1660 90 1720 40" stroke="url(#rb1)" /><path d="M1000 830C1180 760 1300 640 1460 640S1640 520 1720 380" stroke="url(#rb1)" /><path d="M1040 860C1220 800 1330 690 1480 690S1650 580 1720 460" stroke="url(#rb1)" /><path d="M-40 560C70 520 150 640 260 560S300 300 420 260" stroke="url(#rb2)" /></g>
  </svg>;
}
