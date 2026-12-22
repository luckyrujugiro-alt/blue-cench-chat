import { useState } from 'preact/hooks';
import { useBus } from '../state.js';
import { cx } from './common.jsx';

export function Toasts() {
  const [list, setList] = useState([]);
  useBus('toast', (t) => {
    setList((l) => [...l.slice(-2), t]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), t.kind === 'error' ? 5500 : 3500);
  });
  return (
    <div class="toasts" role="status" aria-live="polite">
      {list.map((t) => <div key={t.id} class={cx('toast', t.kind)}>{t.msg}</div>)}
    </div>
  );
}
