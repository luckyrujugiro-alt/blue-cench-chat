// Waiting, sent, delivered, read: drawn the way the person chose.
import { I } from '../lib/icons.jsx';
import { pref } from '../state.js';
import { cx } from './common.jsx';
const SAY = { wait: 'Waiting to send', sent: 'Sent', got: 'Delivered', read: 'Read' };
export function TickArt({ s }) {
  const k = pref('tick', 'check'), n = s === 'sent' ? 1 : 2;
  const art = s === 'wait' ? <I n="clock" s={12} /> : k === 'dots' ? <span class="tk-d">{Array.from({ length: n }, (_, i) => <i key={i} />)}</span> : k === 'heart' ? <I n="heart" s={13} fill={s === 'read'} sw={s === 'sent' ? 1.4 : 2.4} /> : k === 'words' ? <small>{{ sent: 'sent', got: 'arrived', read: 'read' }[s]}</small> : k === 'plane' ? <I n="send" s={13} fill={s === 'read'} sw={s === 'sent' ? 1.4 : 2.4} /> : <svg viewBox="0 0 20 12" width="16" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6.500l3.500 3.500L11.500 2" />{s !== 'sent' && <path d="M8.500 9l1 1L17.500 2" />}</svg>;
  return <span class={cx('tick', s === 'read' && 'read')} role="img" aria-label={SAY[s]}>{art}</span>;
}
