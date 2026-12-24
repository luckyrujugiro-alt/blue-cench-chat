import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, mediaUrl, loadMedia } from '../api.js';
import { bus, useBus, toast, open } from '../state.js';
import { worn } from '../lib/look.js';
import { hue } from '../lib/format.js';

export const cx = (...a) => a.filter(Boolean).join(' ');

// A stored picture. On the server this is a plain URL; in the demo it is read from the browser first.
export function Img({ id, alt = '', class: cls, onLoad, ...rest }) {
  const [src, setSrc] = useState(() => mediaUrl(id));
  useEffect(() => {
    let on = true;
    const s = mediaUrl(id);
    if (s) setSrc(s);
    else {
      setSrc('');
      loadMedia(id).then((u) => on && setSrc(u));
    }
    return () => { on = false; };
  }, [id]);
  if (!src) return <span class={cx('img-ph', cls)} role="img" aria-label={alt} />;
  return <img class={cls} src={src} alt={alt} loading="lazy" decoding="async" draggable={false} onLoad={onLoad} {...rest} />;
}

export function Verified({ k }) { // blue, or gold for the owner and business accounts the owner chose
  return (
    <svg class={cx('vbadge', k === 'gold' && 'gold')} viewBox="0 0 24 24" role="img" aria-label={k === 'gold' ? 'Official account' : 'Verified'}>
      <path d="M12 1.8l2.6 1.9 3.2-.1 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.1L12 22.2l-2.6-1.9-3.2.1-1-3.1-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.1z" fill="currentColor" />
      <path d="M8.2 12.3l2.5 2.5 5-5.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}
// The Blue Cench mark: a neon chat bubble with the Bluetooth rune and signal dots.
export function Mark({ size = 28, glow, flat }) {
  return (
    <svg class={cx('mark', glow && 'glow')} width={size} height={size} viewBox="14 14 72 72" aria-hidden="true">
      <g fill="none" stroke={flat ? 'currentColor' : 'url(#cg)'} stroke-linecap="round" stroke-linejoin="round"><path stroke-width="5.500" d="M33 20h34a13 13 0 0 1 13 13v24a13 13 0 0 1-13 13H42L28 81V69.500A13 13 0 0 1 20 57V33a13 13 0 0 1 13-13z" /><path stroke-width="4.600" d="M39.500 35.500l20 18.500-10 9V27l10 9-20 18.500" /></g>
      <g fill={flat ? 'currentColor' : '#2cc4ff'}><circle cx="34" cy="45" r="2.200" /><circle cx="66" cy="45" r="2.700" /><circle cx="66.500" cy="34.500" r="2" /><circle cx="66.500" cy="55.500" r="2" /></g>
    </svg>
  );
}
export const Word = () => <span class="word">Blue <b>Cench</b></span>;
export function GradientDefs() {
  return (
    <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
      <linearGradient id="cg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#0a6cff" /><stop offset="1" stop-color="#2cc4ff" /></linearGradient>
    </defs></svg>
  );
}
export const Skeleton = ({ n = 3, kind = 'row' }) => <div class={'sk sk-' + kind} role="status" aria-label="Loading">{Array.from({ length: n }, (_, i) => <span key={i}><i /><b /><em /></span>)}</div>;

// ring: 0 none, 1 unseen stories, 2 seen. n: how many stories (the ring is cut into n arcs).
// The style a person chose for their name, and the small mood next to it.
export const nm = (u) => { const v = worn(u, 'name'); return v ? 'nm nm-' + v : undefined; };
// The Pro badge next to a name. The person chooses which one.
export const ProTag = ({ u, s = 15 }) => (u?.pro ? <I n={worn(u, 'badge') || 'crown'} s={s} class={'pro-n pb-' + (worn(u, 'badge') || 'crown')} /> : null);
export const Mood = ({ u }) => (u?.deco?.mood ? <span class="mood" title={u.deco.mood.t || 'Mood'}>{u.deco.mood.e}</span> : null);
export function Avatar({ user, size = 40, ring = 0, n = 1 }) {
  const u = user || {};
  const fb = (u.name || u.username || '?').trim().charAt(0).toUpperCase();
  const em = u.avatar?.startsWith?.('e:') && u.avatar.split(':');
  const seg = n > 1 ? (100 / n - 3).toFixed(2) + ' 3' : undefined;
  return (
    <span class={cx('av', ring > 0 && 'has-ring')} style={{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.42) + 'px' }}>
      {ring > 0 && (
        <svg class={cx('ring', ring === 2 && 'seen')} viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="47" fill="none" pathLength="100" stroke-dasharray={seg} transform="rotate(-90 50 50)" />
        </svg>
      )}
      {worn(u, 'frame') && !ring && <i class={'fr fr-' + worn(u, 'frame')} aria-hidden="true" />}
      <span class="av-in">
        {em ? <span class={cx('av-em', em[1])}><i>{em.slice(2).join(':')}</i></span> : u.avatar?.startsWith?.('data:image/') ? <img src={u.avatar} alt="" class="av-img" /> : u.avatar ? <Img id={u.avatar} alt="" class="av-img" /> : <span class="av-fb" style={{ background: 'hsl(' + hue(u.username || 'x') + ' 48% 38%)' }}>{fb}</span>}
      </span>
    </span>
  );
}
// avatar that opens the stories when there are some, otherwise the profile
export function StoryAvatar({ user, size = 40, ring = 0, n = 1 }) {
  if (ring > 0)
    return (
      <button type="button" class="av-btn" aria-label={'View the story of ' + user.username} onClick={() => open('stories', { userId: user.id })}>
        <Avatar user={user} size={size} ring={ring} n={n} />
      </button>
    );
  return (
    <a class="av-btn" href={'#/u/' + user.username} aria-label={'Open the profile of ' + user.username}>
      <Avatar user={user} size={size} />
    </a>
  );
}

export function Spinner({ label = 'Loading' }) {
  return <div class="spin" role="status" aria-label={label}><i /><i /><i /></div>;
}
export function Empty({ icon, title, text, children }) {
  return (
    <div class="empty">
      {icon && <span class="empty-ic"><I n={icon} s={30} /></span>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
export function ErrorBox({ error, retry }) {
  return (
    <div class="errbox" role="alert">
      <p>{(error && error.message) || 'Something went wrong.'}</p>
      {retry && <button type="button" class="btn ghost" onClick={retry}>Try again</button>}
    </div>
  );
}
// Loads the next page of a list when it scrolls into view.
export function Sentinel({ L, empty }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    if (!el || L.done || L.error || L.loading || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es[0].isIntersecting && L.loadMore(), { rootMargin: '700px' });
    io.observe(el);
    return () => io.disconnect();
  }, [L.done, L.error, L.loading, L.items.length]);
  if (L.error) return <ErrorBox error={L.error} retry={L.items.length ? L.loadMore : L.reload} />;
  if (L.loading) return <Spinner />;
  if (L.done) return !L.items.length && empty ? empty : null;
  return <div ref={ref} class="sentinel" />;
}

export function FollowButton({ user, relation, small, onChange }) {
  const [rel, setRel] = useState(relation);
  const [busy, setBusy] = useState(false);
  useEffect(() => setRel(relation), [relation]);
  useBus('rel', (d) => d.userId === user.id && setRel(d.relation));
  if (rel === 'self') return null;
  async function click() {
    if (busy) return;
    setBusy(true);
    try {
      const r = rel === 'none' ? await api.follow({ userId: user.id }) : await api.unfollow({ userId: user.id });
      setRel(r.relation);
      bus.emit('rel', { userId: user.id, relation: r.relation, followers: r.followers });
      if (onChange) onChange(r);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  const label = rel === 'following' ? 'Following' : rel === 'requested' ? 'Requested' : user.followedBy && rel === 'none' ? 'Follow back' : 'Follow';
  return (
    <button type="button" class={cx('btn', small && 'sm', rel === 'none' ? 'primary' : 'ghost')} disabled={busy} onClick={click} aria-pressed={rel !== 'none'}>
      {label}
    </button>
  );
}

export function UserRow({ user, sub, right, size = 44 }) {
  return (
    <div class="urow">
      <a class="urow-main" href={'#/u/' + user.username}>
        <Avatar user={user} size={size} ring={user.ring || 0} />
        <span class="urow-t">
          <b class="uname">{user.username}{user.verified && <Verified k={user.verified} />}</b>
          <span class="muted">{sub != null ? sub : user.name}</span>
        </span>
      </a>
      {right && <div class="urow-r">{right}</div>}
    </div>
  );
}

export function PageHead({ title, right, back }) {
  return (
    <header class="phead">
      {back && <a class="ibtn" href={back} aria-label="Back"><I n="left" /></a>}
      <h1>{title}</h1>
      {right}
    </header>
  );
}

export function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function trapTab(e, root) {
  const els = [...root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null || x === document.activeElement);
  if (!els.length) { e.preventDefault(); return; }
  const first = els[0], last = els[els.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export async function copyText(text, done = 'Link copied') {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    // Plain-http addresses on a home network have no clipboard API, so fall back to the old way.
    try {
      const box = document.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(box);
      box.select();
      box.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
      box.remove();
    } catch { /* fall through to the message below */ }
  }
  if (ok) toast(done);
  else toast('The browser did not allow copying.', 'error');
}
// A picture, or a video that starts on tap and stops when it leaves the screen.
export function Media({ m, alt, class: cls, auto, onEnd, paused }) {
  const r = useRef(), [on, setOn] = useState(false);
  useEffect(() => {
    const v = r.current; if (!v || auto || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((e) => !e[0].isIntersecting && v.pause(), { threshold: 0.25 }); io.observe(v); return () => io.disconnect();
  }, [m.id]);
  useEffect(() => { if (auto && r.current) paused ? r.current.pause() : r.current.play().catch(() => {}); }, [paused, auto, m.id]);
  if (m.type !== 'video') return <Img id={m.id} alt={alt} class={cls} />;
  return <span class="vid-w"><video ref={r} class={cls} src={mediaUrl(m.id)} poster={m.poster ? mediaUrl(m.poster) : undefined} playsInline preload={auto ? 'auto' : 'metadata'} loop={!auto} controls={on && !auto} aria-label={alt} onPlay={() => setOn(true)} onEnded={onEnd} />
    {!on && !auto && <button type="button" class="vid-p" onClick={() => r.current.play()} aria-label="Play video"><I n="play" s={30} fill /></button>}</span>;
}
export const postLink = (id) => location.origin + location.pathname + '#/p/' + id;

export const Legal = () => <nav class="legal" aria-label="About this service">{[['about', 'About'], ['privacy', 'Privacy'], ['terms', 'Terms'], ['cookies', 'Cookies'], ['contact', 'Contact']].map(([k, l]) => <a key={k} href={'/' + k}>{l}</a>)}</nav>;
