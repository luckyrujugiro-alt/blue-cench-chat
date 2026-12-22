import { useState, useEffect, useRef, useMemo } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { cx, Spinner } from './common.jsx';

const GROUPS = ['Smileys', 'People', '', 'Animals', 'Food', 'Travel', 'Activities', 'Objects', 'Symbols', 'Flags'], FACE = ['😀', '👋', '', '🐻', '🍎', '🚗', '⚽', '💡', '❤️', '🏁'];
const TONE = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];
let data = null;
const load = async () => (data ||= (await (await fetch('/emoji.json')).json()));
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const QUICK = ['❤️', '😂', '👍', '😮', '😢', '🙏'];
export function used(e) { const u = ls('bc.emoji', {}); u[e] = (u[e] || 0) + 1; const top = Object.entries(u).sort((a, b) => b[1] - a[1]).slice(0, 32); put('bc.emoji', Object.fromEntries(top)); }
// One item is [character, name, search words, group, [skin tones]]
export function EmojiPicker({ onPick, onSticker }) {
  const [list, setList] = useState(data), [err, setErr] = useState(false), [q, setQ] = useState(''), [g, setG] = useState(-1), [tone, setTone] = useState(ls('bc.tone', 0)), [mode, setMode] = useState('emoji');
  const box = useRef();
  useEffect(() => { if (!list) load().then(setList, () => setErr(true)); }, []);
  const often = useMemo(() => { const k = Object.entries(ls('bc.emoji', {})).sort((a, b) => b[1] - a[1]).map(([e]) => e); return [...new Set([...k, ...QUICK, '🔥', '🎉', '😍', '👏', '😭', '🤔', '💯', '✨'])].slice(0, 32); }, []);
  const show = useMemo(() => {
    if (!list) return [];
    const t = q.trim().toLowerCase();
    if (t) return list.filter((e) => e[1].includes(t) || e[2].includes(t)).slice(0, 160);
    return g < 0 ? [] : list.filter((e) => e[3] === g);
  }, [list, q, g]);
  const pick = (e) => { used(e); (mode === 'sticker' ? onSticker : onPick)(e); };
  const cell = (c, name) => <button key={c} type="button" class="em" title={name} aria-label={name || c} onClick={() => pick(c)}>{c}</button>;
  const skin = (e) => (tone && e[4] ? e[4][tone - 1] || e[0] : e[0]);
  return (
    <div class={cx('emo', mode === 'sticker' && 'big')} ref={box}>
      {onSticker && <div class="seg-tabs"><button type="button" class={cx('tab', mode === 'emoji' && 'on')} onClick={() => setMode('emoji')}>Emoji</button><button type="button" class={cx('tab', mode === 'sticker' && 'on')} onClick={() => setMode('sticker')}>Big sticker</button></div>}
      <div class="emo-top">
        <input type="search" class="fld" placeholder="Search emoji" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search emoji" />
        <button type="button" class="em" aria-label="Change skin tone" title="Skin tone" onClick={() => { const n = (tone + 1) % 6; setTone(n); put('bc.tone', n); }}>{TONE[tone]}</button>
      </div>
      {!q && <div class="emo-g"><button type="button" class={cx(g < 0 && 'on')} aria-label="Often used" onClick={() => setG(-1)}><I n="clock" s={18} /></button>{GROUPS.map((n, i) => n && <button key={n} type="button" class={cx(g === i && 'on')} aria-label={n} title={n} onClick={() => setG(i)}>{FACE[i]}</button>)}</div>}
      <div class="emo-l">{!q && g < 0 ? often.map((c) => cell(c)) : err ? <p class="muted">The emoji list could not be loaded.</p> : !list ? <Spinner /> : show.length ? show.map((e) => cell(skin(e), e[1])) : <p class="muted">Nothing found.</p>}</div>
    </div>
  );
}
