import { useState, useEffect, useRef, useCallback } from 'preact/hooks';
import { DEF, valid, shadeOf, between } from './lib/look.js';

export const app = { me: null, online: false, firstRun: false, mail: false, pushKey: '', badges: { notifs: 0, requests: 0, messages: 0 } };

// ---------- tiny event bus ----------
const subs = new Map();
export const bus = {
  on(evt, fn) {
    let s = subs.get(evt);
    if (!s) subs.set(evt, (s = new Set()));
    s.add(fn);
    return () => s.delete(fn);
  },
  emit(evt, data) {
    const s = subs.get(evt);
    if (s) for (const fn of [...s]) {
      try { fn(data); } catch (e) { console.error(e); }
    }
  },
};
export function useBus(evt, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => bus.on(evt, (d) => ref.current(d)), [evt]);
}
export const toast = (msg, kind = 'info') => bus.emit('toast', { id: Math.random().toString(36).slice(2), msg, kind });

// ---------- theme ----------
const THEME_KEY = 'bc.theme';
export function getThemePref() {
  try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch { return 'dark'; }
}
export function applyTheme(pref = getThemePref()) {
  const hr = new Date().getHours(), light = pref === 'light' || (pref === 'clock' && hr >= 7 && hr < 19) || (pref === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.setAttribute('content', light ? '#f2f6fc' : '#02040d');
}
export function setThemePref(pref) {
  try { localStorage.setItem(THEME_KEY, pref); } catch {}
  applyTheme(pref);
  bus.emit('theme', pref);
}
// The device changed between light and dark: follow it at once, without a reload.
if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (getThemePref() === 'system') { applyTheme(); bus.emit('theme', 'system'); } });

// ---------- the person's own look: font, moving effects, first screen. Kept on this device ----------
export const FONTS = { figtree: ['Standard', '"Figtree"'], algerian: ['Algerian', 'Algerian,"BC algerian"'], poppins: ['Poppins', '"BC poppins"'], nunito: ['Nunito', '"BC nunito"'], playfair: ['Playfair', '"BC playfair"'], orbitron: ['Orbitron', '"BC orbitron"'], pacifico: ['Pacifico', '"BC pacifico"'], dancing: ['Dancing Script', '"BC dancing"'], caveat: ['Caveat', '"BC caveat"'], lobster: ['Lobster', '"BC lobster"'], bebas: ['Bebas Neue', '"BC bebas"'], righteous: ['Righteous', '"BC righteous"'], comic: ['Comic', '"BC comic"'], pixel: ['Pixel', '"BC pixel"'], mono: ['Typewriter', '"BC mono"'] };
export const fontCss = (k) => (FONTS[k] || FONTS.figtree)[1] + ',system-ui,-apple-system,"Segoe UI",sans-serif';
export const pref = (k, d = '') => { try { return localStorage.getItem('bc.' + k) ?? d; } catch { return d; } };
export const setPref = (k, v) => { try { localStorage.setItem('bc.' + k, v); } catch {} applyLook(); bus.emit('look'); };
export const lookNow = () => Object.fromEntries(Object.keys(DEF).map((k) => { const v = pref(k, DEF[k]); return [k, valid(k, v) ? v : DEF[k]]; }));
export function setLook(o) { for (const k in DEF) { const v = o[k] ?? DEF[k]; try { v === DEF[k] ? localStorage.removeItem('bc.' + k) : localStorage.setItem('bc.' + k, v); } catch {} } applyLook(); bus.emit('look'); }
export function applyLook() {
  const L = lookNow(), d = document.documentElement; for (const k of ['bub', 'face', 'rad', 'size', 'space', 'btn', 'move', 'scene']) { if (L[k] === DEF[k]) delete d.dataset[k]; else d.dataset[k] = L[k]; }
  if (L.shade === DEF.shade) { delete d.dataset.shade; for (const v of ['--k', '--k1', '--k2']) d.style.removeProperty(v); } else { const [a, b] = shadeOf(L.shade); d.dataset.shade = 'own'; d.style.setProperty('--k', a); d.style.setProperty('--k1', between(a, b)); d.style.setProperty('--k2', b); }
  const f = L.font, r = d; if (f === 'figtree') r.style.removeProperty('--font'); else r.style.setProperty('--font', fontCss(f)); r.dataset.font = f; }

// ---------- routing (hash based) ----------
export function parseRoute(h = location.hash) {
  const p = String(h || '#/').replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const [a, b] = p;
  if (!a) return { name: 'home' };
  if (a === 'explore') return { name: 'explore' };
  if (a === 'messages') return { name: 'messages', id: b || null };
  if (a === 'groups') return { name: 'messages', id: null, only: 'group' };
  if (['calls', 'stats', 'rewards', 'shop', 'business', 'help', 'nearby', 'stories', 'pro', 'studio', 'kept'].includes(a)) return { name: a };
  if (['join', 'verify', 'reset', 'product'].includes(a) && b) return { name: a, id: b };
  if (a === 'notifications') return { name: 'notifications' };
  if (a === 'saved') return { name: 'saved' };
  if (a === 'u' && b) return { name: 'profile', username: b.toLowerCase() };
  if (a === 'p' && b) return { name: 'post', id: b };
  if (a === 'tag' && b) return { name: 'tag', tag: b.toLowerCase() };
  if (a === 'settings') return { name: 'settings' };
  if (a === 'admin') return { name: 'admin' };
  return { name: 'home' };
}
export const routeKey = (r) => (r.name === 'messages' ? 'messages' : r.name) + ':' + (r.name === 'messages' ? '' : r.username || r.id || r.tag || '');
export const nav = { route: parseRoute(), bg: null };
let lastKey = null;
export function syncRoute(force) {
  const h = location.hash || '#/';
  const st = history.state;
  const key = h + '|' + ((st && st.bg) || '');
  if (!force && key === lastKey) return;
  lastKey = key;
  const route = parseRoute(h);
  nav.route = route;
  nav.bg = route.name === 'post' && st && st.bg ? parseRoute(st.bg) : null;
  closeAllOverlays();
  bus.emit('route', nav);
}
export function go(hash) {
  if ((location.hash || '#/') === hash) { syncRoute(true); return; }
  location.hash = hash;
}
export function openPost(id, focus) {
  nav.focus = !!focus; // lets the post screen put the cursor in the comment box
  history.pushState({ bg: location.hash || '#/' }, '', '#/p/' + id);
  syncRoute();
}
export function closePost() {
  if (history.state && history.state.bg) history.back();
  else { history.replaceState(null, '', '#/'); syncRoute(true); }
}
export function startRouter() {
  const on = () => syncRoute();
  addEventListener('popstate', on);
  addEventListener('hashchange', on);
  syncRoute(true);
}

// ---------- overlays (dialogs, sheets, story viewer) ----------
export const overlays = [];
let oseq = 0;
export function openOverlay(render, opts = {}) {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  const o = { id: ++oseq, render, opts, resolve, opener: document.activeElement };
  overlays.push(o);
  bus.emit('overlays');
  return { id: o.id, close: (v) => closeOverlay(o.id, v), promise };
}
export function closeOverlay(id, value) {
  const i = overlays.findIndex((o) => o.id === id);
  if (i < 0) return;
  const [o] = overlays.splice(i, 1);
  bus.emit('overlays');
  o.resolve(value);
  try { if (o.opener && o.opener.isConnected && o.opener.focus) o.opener.focus(); } catch {}
}
export function closeAllOverlays() {
  while (overlays.length) closeOverlay(overlays[overlays.length - 1].id);
}

// ---------- data hooks ----------
export function useLoad(fn, deps = []) {
  const [st, setSt] = useState({ data: null, error: null, loading: true });
  const gen = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const load = useCallback(() => {
    const g = ++gen.current;
    setSt((s) => ({ ...s, loading: true, error: null }));
    Promise.resolve()
      .then(() => fnRef.current())
      .then(
        (data) => g === gen.current && setSt({ data, error: null, loading: false }),
        (error) => g === gen.current && setSt((s) => ({ ...s, error, loading: false }))
      );
  }, []);
  useEffect(() => {
    load();
    return () => { gen.current++; };
  }, deps);
  const set = useCallback((f) => setSt((s) => ({ ...s, data: typeof f === 'function' ? f(s.data) : f })), []);
  return { ...st, reload: load, set };
}

// Paged lists. fetchPage(cursor) returns { items, next }; a null `next` means the end.
export function useInfinite(fetchPage, deps = [], opts = {}) {
  const [st, setSt] = useState({ items: [], cursor: undefined, done: false, loading: true, error: null, extra: null });
  const gen = useRef(0);
  const busy = useRef(false);
  const ref = useRef(st);
  ref.current = st;
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const run = useCallback(async (reset) => {
    if (!reset && (busy.current || ref.current.done)) return;
    const g = reset ? ++gen.current : gen.current;
    busy.current = true;
    const cur = reset ? undefined : ref.current.cursor;
    setSt((s) => (reset ? { items: [], cursor: undefined, done: false, loading: true, error: null, extra: null } : { ...s, loading: true, error: null }));
    try {
      const r = await fetchRef.current(cur);
      if (g !== gen.current) return;
      setSt((s) => ({ items: reset ? r.items : [...s.items, ...r.items], cursor: r.next, done: r.next == null, loading: false, error: null, extra: r }));
    } catch (error) {
      if (g === gen.current) setSt((s) => ({ ...s, loading: false, error }));
    } finally {
      if (g === gen.current) busy.current = false;
    }
  }, []);
  useEffect(() => {
    run(true);
    return () => { gen.current++; busy.current = false; };
  }, deps);
  // Fetches the first page again without blanking the list; a quiet pull to refresh.
  const refresh = useCallback(async () => {
    if (busy.current) return;
    const g = ++gen.current;
    try {
      const r = await fetchRef.current(undefined);
      if (g === gen.current) setSt({ items: r.items, cursor: r.next, done: r.next == null, loading: false, error: null, extra: r });
    } catch {}
  }, []);
  const patch = useCallback((id, p) => setSt((s) => ({ ...s, items: s.items.map((x) => (x.id === id ? { ...x, ...p } : x)) })), []);
  const remove = useCallback((id) => setSt((s) => ({ ...s, items: s.items.filter((x) => x.id !== id) })), []);
  const setItems = useCallback((f) => setSt((s) => ({ ...s, items: typeof f === 'function' ? f(s.items) : f })), []);
  useBus('post', (d) => opts.posts && patch(d.id, d.patch));
  useBus('gone', (d) => opts.posts && d.kind === 'post' && remove(d.id));
  return { ...st, reload: () => run(true), refresh, loadMore: () => run(false), patch, remove, setItems };
}

export function patchPost(id, patch) {
  bus.emit('post', { id, patch });
}

// Screens open each other through this registry, so modules never import each other in a circle.
export const openers = {};
export const open = (name, arg) => (openers[name] ? openers[name](arg) : undefined);
