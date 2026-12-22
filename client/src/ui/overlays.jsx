import { useEffect, useRef, useState } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { overlays, openOverlay, closeOverlay, useBus, bus } from '../state.js';
import { cx, trapTab } from './common.jsx';

export function OverlayHost() {
  const [, tick] = useState(0);
  useBus('overlays', () => tick((n) => n + 1));
  useEffect(() => {
    const on = (e) => {
      if (e.key === 'Escape' && overlays.length) {
        const o = overlays[overlays.length - 1];
        if (!o.opts.noEsc) { e.stopImmediatePropagation(); closeOverlay(o.id); }
      }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  return <>{overlays.map((o) => <Layer key={o.id} o={o} />)}</>;
}

function Layer({ o }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    const f = el.querySelector('[data-autofocus]') || el.querySelector('input:not([type=file]),textarea,select,button,[href]');
    (f || el).focus({ preventScroll: true });
  }, []);
  const close = (v) => closeOverlay(o.id, v);
  return (
    <div class={cx('ovl', 'ovl-' + (o.opts.kind || 'dialog'))} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !o.opts.sticky && close()}>
      <div class="ovl-box" role="dialog" aria-modal="true" aria-label={o.opts.label || 'Dialog'} tabIndex={-1} ref={ref} onKeyDown={(e) => e.key === 'Tab' && trapTab(e, ref.current)}>
        {o.render({ close })}
      </div>
    </div>
  );
}

export function Dialog({ title, close, children, footer, wide, back }) {
  return (
    <div class={cx('dlg', wide && 'wide')}>
      <header class="dlg-h">
        {back ? <button type="button" class="ibtn" onClick={back} aria-label="Back"><I n="left" /></button> : <span class="dlg-sp" />}
        <h2>{title}</h2>
        <button type="button" class="ibtn" onClick={() => close()} aria-label="Close"><I n="x" /></button>
      </header>
      <div class="dlg-b">{children}</div>
      {footer && <footer class="dlg-f">{footer}</footer>}
    </div>
  );
}

export function confirmBox({ title, text, ok = 'Confirm', danger = false }) {
  return openOverlay(
    ({ close }) => (
      <div class="dlg sm">
        <div class="dlg-b center">
          <h2>{title}</h2>
          {text && <p class="muted">{text}</p>}
        </div>
        <div class="dlg-act">
          <button type="button" class={cx('btn', danger ? 'danger' : 'primary')} onClick={() => close(true)} data-autofocus>{ok}</button>
          <button type="button" class="btn ghost" onClick={() => close(false)}>Cancel</button>
        </div>
      </div>
    ),
    { label: title }
  ).promise.then(Boolean);
}

export function actionSheet(items, title) {
  return openOverlay(
    ({ close }) => (
      <div class="dlg sheet">
        {title && <div class="sheet-t">{title}</div>}
        {items.filter(Boolean).map((it, i) => (
          <button key={i} type="button" class={cx('sheet-i', it.danger && 'danger')} onClick={() => { close(); if (it.onClick) it.onClick(); }}>
            {it.icon && <I n={it.icon} s={20} />}
            <span>{it.label}</span>
          </button>
        ))}
        <button type="button" class="sheet-i cancel" onClick={() => close()}>Cancel</button>
      </div>
    ),
    { label: title || 'Actions' }
  );
}
export { bus };
