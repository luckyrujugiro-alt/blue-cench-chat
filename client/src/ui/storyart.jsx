// Draws the designed part of a story, a note or a text post: background, font, moving text, stickers and effects.
import { fontCss } from '../state.js';
import { cx } from './common.jsx';
import { Fx } from './fx.jsx';
export const BGS = Array.from({ length: 16 }, (_, i) => 'g' + (i + 1));
export const textStyle = (s = {}) => ({ fontFamily: s.font && s.font !== 'figtree' ? fontCss(s.font) : undefined, color: s.color, textAlign: s.align });
export function Words({ text, s = {} }) { return s.move === 'wave' ? <span class="mv-wave" aria-label={text}>{[...text].map((c, i) => <i key={i} aria-hidden="true" style={{ animationDelay: (i % 14) * 0.09 + 's' }}>{c}</i>)}</span> : <span class={s.move && 'mv-' + s.move} key={s.move}>{text}</span>; }
export function Stickers({ list, onDown }) { return (list || []).map((x, i) => <span key={i} class="stk-a" style={{ left: x.x * 100 + '%', top: x.y * 100 + '%', fontSize: 3.2 * x.s + 'rem' }} onPointerDown={onDown && ((e) => onDown(e, i))}><i style={{ animationDelay: -i * 0.4 + 's' }}>{x.e}</i></span>); }
export function StoryArt({ st, still }) { const s = st.style || {}; return <div class={cx('sv-text', st.bg)}>{!still && s.fx && <Fx k={s.fx} />}{st.text && <p style={textStyle(s)}><Words text={st.text} s={still ? {} : s} /></p>}<Stickers list={s.stickers} /></div>; }
