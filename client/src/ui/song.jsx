// Songs for posts, stories and notes: from this device, or the 30 second previews of the iTunes catalogue. The person picks the part people hear.
import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, uploadFile } from '../api.js';
import { bus, useBus, openOverlay, openers, toast } from '../state.js';
import { cx, useDebounced, Spinner } from './common.jsx';
import { Dialog } from './overlays.jsx';
import { mmss } from './voice.jsx';
let au = null, cur = null, tm = 0;
const urlOf = (s) => s.preview || (s.src === 'own' ? '/media/' + s.media : s.url);
export function stopSong() { clearInterval(tm); au?.pause(); if (cur) { cur = null; bus.emit('song'); } }
export function playSong(s, key) { // plays the chosen part in a loop
  if (au) au.pause(); clearInterval(tm); au = new Audio(urlOf(s)); cur = key; au.currentTime = s.start || 0; const p = au.play();
  tm = setInterval(() => { if (au.currentTime >= (s.start || 0) + s.len || au.ended) { au.currentTime = s.start || 0; au.play().catch(() => {}); } }, 200); bus.emit('song'); return p;
}
addEventListener('hashchange', () => stopSong());
export function SongChip({ s, id }) {
  const [, t] = useState(0); useBus('song', () => t((x) => x + 1)); const on = cur === id;
  useEffect(() => () => { if (cur === id) stopSong(); }, []);
  return <span class={cx('song', on && 'on')}><button type="button" onClick={() => (on ? stopSong() : playSong(s, id).catch(() => { stopSong(); toast('This song cannot be played now.', 'error'); }))} aria-label={(on ? 'Pause ' : 'Play ') + s.title}><I n={on ? 'pause' : 'play'} s={14} fill /></button><span class="eq" aria-hidden="true"><i /><i /><i /></span><span class="song-t"><b>{s.title}</b>{s.artist && ' ' + s.artist}</span>{s.src === 'web' && s.link && <a href={s.link} target="_blank" rel="noopener noreferrer" aria-label="Open in Apple Music">Apple Music</a>}</span>;
}
function Trim({ s, set }) { // choose where the song starts and how long it plays
  const [dur, setDur] = useState(0);
  useEffect(() => { const a = new Audio(urlOf(s)); a.preload = 'metadata'; a.onloadedmetadata = () => { setDur(a.duration); if (s.len > a.duration) set({ ...s, len: Math.max(5, Math.floor(a.duration)) }); }; }, [urlOf(s)]);
  const max = Math.max(0, dur - s.len), hear = (n) => playSong(n, 'trim').catch(() => {});
  return <div class="trim"><b>{s.title}</b><span class="muted">{s.artist}</span>
    <div class="trim-bar" aria-hidden="true">{Array.from({ length: 48 }, (_, i) => <i key={i} class={cx(dur && i / 48 >= s.start / dur && i / 48 <= (s.start + s.len) / dur && 'on')} style={{ height: 22 + 70 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) + '%' }} />)}</div>
    <label class="lbl" for="tr-s">Starts at {mmss(s.start)}</label><input id="tr-s" type="range" min="0" max={max || 0} step="0.5" value={s.start} disabled={!max} onInput={(e) => set({ ...s, start: +e.target.value })} onChange={(e) => hear({ ...s, start: +e.target.value })} />
    <div class="lbl">Length</div><div class="seg-tabs">{[10, 15, 30, 60].filter((n) => !dur || n <= Math.ceil(dur)).map((n) => <button key={n} type="button" class={cx('tab', s.len === n && 'on')} onClick={() => { const x = { ...s, len: n, start: Math.min(s.start, Math.max(0, dur - n)) }; set(x); hear(x); }}>{n} s</button>)}</div>
    <button type="button" class="btn ghost" onClick={() => hear(s)}><I n="play" s={16} fill /> Listen to this part</button></div>;
}
openers.pickSong = (done) => {
  const o = openOverlay(({ close }) => {
    const [tab, setTab] = useState('net'), [q, setQ] = useState(''), dq = useDebounced(q.trim(), 400), [r, setR] = useState(null), [err, setErr] = useState(''), [s, setS] = useState(null), [busy, setBusy] = useState(''), file = useRef();
    useEffect(() => { let on = true; if (!dq) { setR(null); return; } setErr(''); api.songs({ q: dq }).then((x) => on && setR(x.items), (e) => on && (setErr(e.message), setR([]))); return () => { on = false; }; }, [dq]);
    const own = (f) => { if (!f) return; if (f.size > 25e6) return toast('Songs can be up to 25 MB.', 'error'); setS({ src: 'own', file: f, preview: URL.createObjectURL(f), title: f.name.replace(/\.\w+$/, '').slice(0, 100), artist: '', start: 0, len: 15 }); };
    const use = async () => { stopSong(); try { let x = s; if (s.file) { setBusy('Uploading'); x = { ...s, media: (await uploadFile(s.file, { kind: 'audio', name: s.file.name }, (n) => setBusy('Uploading, ' + Math.round(n * 100) + '%'))).id, file: undefined }; } close(); done(x); } catch (e) { toast(e.message, 'error'); setBusy(''); } };
    return <Dialog title="Add a song" close={close} footer={s && <div class="row-btns"><button type="button" class="btn ghost" onClick={() => { stopSong(); setS(null); }}>Back</button><button type="button" class="btn primary" disabled={!!busy} onClick={use}>{busy || 'Use this part'}</button></div>}>
      {s ? <Trim s={s} set={setS} /> : <><div class="seg-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'net'} class={cx('tab', tab === 'net' && 'on')} onClick={() => setTab('net')}>Online</button><button type="button" role="tab" aria-selected={tab === 'own'} class={cx('tab', tab === 'own' && 'on')} onClick={() => setTab('own')}>This device</button></div>
        {tab === 'own' ? <div class="drop"><I n="music" s={36} /><p>Choose a song file from this device.</p><button type="button" class="btn primary" onClick={() => file.current.click()}>Choose a song</button><input ref={file} type="file" accept="audio/*" hidden onChange={(e) => { own(e.target.files[0]); e.target.value = ''; }} /><p class="muted small">Only share music you made or are allowed to share.</p></div>
          : <><div class="dlg-search"><I n="search" s={18} /><input type="search" placeholder="Song or artist" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search songs" data-autofocus /></div>{err && <p class="form-err">{err}</p>}{dq && !r && <Spinner />}
            {r?.map((x) => <button type="button" class="urow-main pick" key={x.url} onClick={() => { const n = { src: 'web', ...x, start: 0, len: 15 }; setS(n); playSong(n, 'trim').catch(() => {}); }}>{x.art ? <img class="song-a" src={x.art} alt="" /> : <span class="tag-ic sm"><I n="music" s={18} /></span>}<span class="urow-t"><b>{x.title}</b><span class="muted">{x.artist}</span></span></button>)}{r && !r.length && !err && <p class="muted pad">No songs found.</p>}<p class="muted small">Online songs are 30 second previews from the iTunes catalogue.</p></>}</>}
    </Dialog>;
  }, { label: 'Add a song' });
  o.promise.then(stopSong);
};
