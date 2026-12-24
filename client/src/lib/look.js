// Every design choice in the Design studio, in one place. Kept on this device; a look can be shared as a short code.
export const SHADES = { blue: ['Cench blue', '#0a5cff', '#2cc4ff'], sky: ['Sky', '#0878b8', '#5fd4ff'], teal: ['Teal', '#0a7f7a', '#3ce0cf'], mint: ['Mint', '#0d8060', '#5cf0b8'], green: ['Forest', '#1f7d2f', '#7be36a'], lime: ['Lime', '#5a7800', '#c8f04a'], gold: ['Gold', '#946200', '#ffcb45'], orange: ['Orange', '#b84c00', '#ffa04a'], red: ['Red', '#cf1f35', '#ff7a7a'], rose: ['Rose', '#cc1f6a', '#ff86b8'], pink: ['Pink', '#bb2aa0', '#ff8ce8'], violet: ['Violet', '#8a35e0', '#cf9bff'], indigo: ['Indigo', '#4b45e6', '#9d9bff'], coffee: ['Coffee', '#86583a', '#e0b08a'], steel: ['Steel', '#4f6480', '#b4c9e4'], mono: ['Black and white', '#5b5f68', '#e8ebf2'] };
export const SCENES = { flow: 'Light ribbons', plain: 'Plain', aurora: 'Aurora', stars: 'Stars', hills: 'Hills at night', dawn: 'Sunrise', waves: 'Waves', grid: 'Neon grid', dots: 'Dots', circuit: 'Circuit', imigongo: 'Imigongo', bubbles: 'Bubbles', rain: 'Rain', fly: 'Fireflies', mesh: 'Soft colours', paper: 'Paper' };
export const BUBS = { glass: 'Glow', flat: 'Flat', line: 'Outline', soft: 'Pillow', comic: 'Comic', pixel: 'Pixel', candy: 'Candy', paper: 'Note paper', glassy: 'Glass', leaf: 'Leaf', cut: 'Cut corner', plain: 'No bubble' };
export const FACES = { circle: 'Circle', soft: 'Rounded', square: 'Square', hex: 'Hexagon', drop: 'Drop', flower: 'Flower', shield: 'Shield' };
export const RADII = { none: 'Sharp', small: 'Small', normal: 'Normal', big: 'Round' };
export const SIZES = { s: 'Small', m: 'Normal', l: 'Large', xl: 'Larger', xxl: 'Largest' };
export const SPACES = { tight: 'Compact', normal: 'Normal', airy: 'Roomy' };
export const TICKS = { check: 'Ticks', dots: 'Dots', heart: 'Hearts', words: 'Words', plane: 'Planes' };
export const TYPES = { face: 'Face', dots: 'Dots', wave: 'Wave', pulse: 'Pulse', pen: 'Pen' };
export const BTNS = { fill: 'Filled', line: 'Outline', pill: 'Pill', deep: 'Raised' };
export const MOVES = { full: 'Lively', calm: 'Calm', off: 'Still' };
export const FRAMES = { gold: 'Gold', neon: 'Neon', fire: 'Fire', ice: 'Ice', rainbow: 'Rainbow', rose: 'Rose', forest: 'Forest', crown: 'Crown', pulse: 'Pulse', dots: 'Dots', imigongo: 'Imigongo', galaxy: 'Galaxy', silver: 'Silver', snow: 'Snow' };
export const NAMES = { gold: 'Gold', neon: 'Neon', fire: 'Fire', ice: 'Ice', rainbow: 'Rainbow', glow: 'Glow', royal: 'Royal', mint: 'Mint', sunset: 'Sunset', shine: 'Shine' };
export const PAGES = { ocean: 'Ocean', violet: 'Violet', ember: 'Ember', forest: 'Forest', gold: 'Gold', rose: 'Rose', night: 'Night', aurora: 'Aurora' };
// These come with Cench Pro. Friends see them too.
export const PRO_DECO = {
  frame: { aurora: 'Aurora', bolt: 'Lightning', holo: 'Hologram', orbit: 'Orbit', lava: 'Lava', petal: 'Petals', tide: 'Tide', royalty: 'Royal' },
  name: { holo: 'Hologram', lava: 'Lava', aurora: 'Aurora', electric: 'Electric', liquid: 'Liquid gold', starlight: 'Starlight' },
  bub: { gold: 'Gold', plasma: 'Plasma', emerald: 'Emerald', sunset: 'Sunset', ice: 'Ice', ember: 'Ember', galaxy: 'Galaxy', rose: 'Rose' },
  badge: { crown: 'Crown', star: 'Star', bolt: 'Bolt', heart: 'Heart', spark: 'Spark', moon: 'Moon', sun: 'Sun', shield: 'Shield' },
  page: { nebula: 'Nebula', holo: 'Hologram', magma: 'Magma', tide: 'Tide', emerald: 'Emerald', royal: 'Royal' },
};
// What a person shows now. Pro styles are hidden when their Pro has ended.
export function worn(u, k) { const v = u?.deco?.[k]; return !v || ((k === 'badge' || k === 'bub' || Object.hasOwn(PRO_DECO[k] || {}, v)) && !u.pro) ? '' : v; }
export const DEF = { shade: 'blue', scene: 'flow', bub: 'glass', face: 'circle', rad: 'normal', size: 'm', space: 'normal', tick: 'check', typ: 'face', btn: 'fill', move: 'full', font: 'figtree', wall: 'w10' };
export const LOOKS = {
  cench: ['Cench', {}], kigali: ['Kigali night', { shade: 'gold', scene: 'hills', bub: 'soft', wall: 'w13' }], imigongo: ['Imigongo', { shade: 'coffee', scene: 'imigongo', bub: 'cut', wall: 'w14', face: 'square', rad: 'small' }],
  aurora: ['Northern light', { shade: 'mint', scene: 'aurora', bub: 'glassy', wall: 'w15' }], candy: ['Candy shop', { shade: 'pink', scene: 'bubbles', bub: 'candy', wall: 'w16', font: 'nunito', face: 'flower', rad: 'big', tick: 'heart' }],
  arcade: ['Arcade', { shade: 'violet', scene: 'grid', bub: 'pixel', wall: 'w17', font: 'pixel', face: 'square', rad: 'none', size: 's' }], paper: ['Notebook', { shade: 'steel', scene: 'paper', bub: 'paper', wall: 'w18', font: 'caveat', size: 'l', typ: 'pen' }],
  matrix: ['Hacker', { shade: 'green', scene: 'circuit', bub: 'line', wall: 'w9', font: 'mono', rad: 'none', tick: 'words', typ: 'dots' }], sun: ['Sunrise', { shade: 'orange', scene: 'dawn', bub: 'leaf', wall: 'w19', font: 'poppins' }],
  love: ['Love letter', { shade: 'rose', scene: 'fly', bub: 'soft', wall: 'w3', font: 'dancing', size: 'l', tick: 'heart' }], quiet: ['Quiet', { shade: 'mono', scene: 'plain', bub: 'flat', wall: 'w7', move: 'off', space: 'airy', typ: 'dots' }],
  storm: ['Rainy day', { shade: 'sky', scene: 'rain', bub: 'glassy', wall: 'w8' }], comic: ['Comic book', { shade: 'red', scene: 'dots', bub: 'comic', wall: 'w4', font: 'comic', btn: 'deep' }], space: ['Space', { shade: 'indigo', scene: 'stars', bub: 'glass', wall: 'w11', font: 'orbitron', face: 'hex', typ: 'pulse' }],
};
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const onWhite = (h) => 1.05 / (lum(h) + 0.05);
const mix = (h, to, p) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - p) + parseInt(to.slice(i, i + 2), 16) * p).toString(16).padStart(2, '0')).join('');
// White words must stay readable on any colour a person picks, so a pale colour is made darker where words sit on it.
export function shadeOf(v) { if (SHADES[v]) return SHADES[v].slice(1); if (!/^#[0-9a-f]{6}$/i.test(v)) return SHADES.blue.slice(1); let k = v, k2 = v, i = 0; while (onWhite(k) < 4.6 && i++ < 30) k = mix(k, '#000000', 0.08); i = 0; while (lum(k2) < 0.32 && i++ < 30) k2 = mix(k2, '#ffffff', 0.1); return [k, k2]; }
const KEYS = Object.keys(DEF), OK = { shade: SHADES, scene: SCENES, bub: BUBS, face: FACES, rad: RADII, size: SIZES, space: SPACES, tick: TICKS, typ: TYPES, btn: BTNS, move: MOVES };
export const valid = (k, v) => (k === 'font' ? /^[a-z]{3,12}$/.test(v) : k === 'wall' ? /^w([1-9]|[12][0-9])$/.test(v) : k === 'shade' && /^#[0-9a-f]{6}$/i.test(v) ? true : !!OK[k] && Object.hasOwn(OK[k], v));
export const toCode = (o) => 'CENCH-' + KEYS.map((k, n) => (o[k] !== DEF[k] ? String.fromCharCode(97 + n) + o[k].replace('#', '_') : '')).filter(Boolean).join('.');
export function fromCode(s) { const m = /CENCH-([\w.]*)/i.exec(String(s).trim()); if (!m) return null; const o = {}; for (const p of m[1].split('.').filter(Boolean)) { const k = KEYS[p.charCodeAt(0) - 97], v = p.slice(1).replace('_', '#'); if (k && valid(k, v)) o[k] = v; } return o; }
export const between = (a, b) => mix(a, b, 0.12);
