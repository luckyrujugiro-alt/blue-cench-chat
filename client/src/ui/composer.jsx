import { useState, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, uploadImage, uploadFile } from '../api.js';
import { readVideo } from '../lib/video.js';
import { app, bus, openOverlay, openers, toast, go } from '../state.js';
import { cx } from './common.jsx';
import { Dialog } from './overlays.jsx';
import { BGS, textStyle } from './storyart.jsx';
import { FONTS, fontCss } from '../state.js';
import { resizeImage, readDataUrl } from '../lib/image.js';

const FILTERS = ['none', 'aqua', 'dusk', 'noir', 'vivid', 'fade', 'warm', 'cool', 'sepia', 'pop'];
const NAMES = { none: 'Original', aqua: 'Aqua', dusk: 'Dusk', noir: 'Noir', vivid: 'Vivid', fade: 'Fade', warm: 'Warm', cool: 'Cool', sepia: 'Sepia', pop: 'Pop' };
const MAX = 10;

export const Audience = ({ v, set }) => <><div class="lbl">Who can see this</div><div class="seg-tabs" role="radiogroup" aria-label="Who can see this">{[['all', 'Everyone', 'compass'], ['followers', 'Followers', 'users']].map(([k, l, i]) => <button key={k} type="button" role="radio" aria-checked={v === k} class={cx('tab', v === k && 'on')} onClick={() => set(k)}><I n={i} s={17} /> {l}</button>)}</div></>;
function Composer({ close }) {
  const [items, setItems] = useState([]); // { blob, w, h, url, filter, alt }
  const [cur, setCur] = useState(0);
  const [caption, setCaption] = useState('');
  const [place, setPlace] = useState('');
  const [off, setOff] = useState(false), [aud, setAud] = useState(app.me.private ? 'followers' : 'all');
  const [song, setSong] = useState(null), [look, setLook] = useState({});
  const [busy, setBusy] = useState('');
  const [drag, setDrag] = useState(false);
  const fileRef = useRef();

  async function add(files) {
    const list = [...files].filter((f) => /^(image|video)\//.test(f.type)).slice(0, MAX - items.length);
    if (!list.length) { toast('Choose photos or videos.', 'error'); return; }
    setBusy('Preparing');
    const out = [];
    for (const f of list) {
      try {
        if (/^video/.test(f.type)) { const v = await readVideo(f); out.push({ blob: f, video: v, w: v.w, h: v.h, url: await readDataUrl(v.poster), filter: 'none', alt: '' }); continue; }
        const r = await resizeImage(f, 1440);
        out.push({ ...r, url: await readDataUrl(r.blob), filter: 'none', alt: '' });
      } catch (e) { toast(e.message, 'error'); }
    }
    setBusy('');
    if (out.length) { setItems((it) => [...it, ...out]); if (!items.length) setCur(0); }
  }
  const it = items[cur];
  const patch = (p) => setItems((all) => all.map((x, k) => (k === cur ? { ...x, ...p } : x)));
  function remove(k) {
    setItems((all) => all.filter((_, j) => j !== k));
    setCur((c) => Math.max(0, Math.min(c, items.length - 2)));
  }
  async function share() {
    try {
      const media = [];
      for (let k = 0; k < items.length; k++) {
        setBusy('Uploading ' + (k + 1) + ' of ' + items.length);
        const x = items[k], poster = x.video && (await uploadImage(x.video.poster, x.video.pw, x.video.ph)).id;
        const up = x.video ? await uploadFile(x.blob, { kind: 'video', w: x.w, h: x.h, dur: x.video.dur }, (n) => setBusy('Uploading video, ' + Math.round(n * 100) + '%')) : await uploadImage(x.blob, x.w, x.h);
        media.push({ id: up.id, poster, alt: items[k].alt, filter: items[k].filter });
      }
      setBusy('Sharing');
      const post = await api.createPost({ media, caption, location: place, commentsOff: off, audience: aud, song, style: items.length ? undefined : look });
      bus.emit('newpost', post);
      close();
      go('#/');
      toast('Your post is live');
    } catch (e) {
      toast(e.message, 'error');
      setBusy('');
    }
  }
  const music = <div class="row-btns"><button type="button" class="btn ghost sm" onClick={() => openers.pickSong(setSong)}><I n="music" s={16} /> {song ? song.title : 'Add a song'}</button>{song && <button type="button" class="btn ghost sm" onClick={() => setSong(null)}>Remove song</button>}</div>;
  const picker = <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />;

  if (!items.length) {
    return (
      <Dialog title="New post" close={close} footer={caption.trim() && <button type="button" class="btn primary block" disabled={!!busy} onClick={share}>{busy || 'Share text post'}</button>}>
        {picker}
        <textarea class={cx('fld say-t', look.bg)} style={look.bg ? { ...textStyle(look), textAlign: 'center' } : undefined} rows={look.bg ? 5 : 3} maxLength={2200} placeholder="Write something, or add photos below" value={caption} onInput={(e) => setCaption(e.target.value)} aria-label="Post text" />
        {caption.trim() && <><div class="lbl">Design</div><div class="bgpick left">{['', ...BGS].map((b) => <button key={b} type="button" class={cx('bgdot', b || 'nb', (look.bg || '') === b && 'on')} aria-label={b ? 'Background ' + b.slice(1) : 'No background'} onClick={() => setLook({ ...look, bg: b || undefined })} />)}</div>{look.bg && <div class="font-r">{Object.entries(FONTS).map(([k, [l]]) => <button key={k} type="button" class={cx((look.font || 'figtree') === k && 'on')} style={{ fontFamily: fontCss(k) }} onClick={() => setLook({ ...look, font: k })}>{l}</button>)}</div>}{music}<Audience v={aud} set={setAud} /></>}
        <div class={cx('drop', 'big', drag && 'over')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
          <I n="images" s={46} />
          <h3>{busy || 'Drag photos or videos here'}</h3>
          <button type="button" class="btn primary" onClick={() => fileRef.current.click()} data-autofocus disabled={!!busy}>Select from this device</button>
          <p class="muted">Up to {MAX} photos and videos. Large photos are shrunk first. Videos can be up to 80 MB.</p>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog wide title="New post" close={close} footer={null}>
      {picker}
      <div class="cmp">
        <div class="cmp-prev">
          <div class="cmp-stage">
            <img class={'f-' + it.filter} src={it.url} alt={it.alt || 'Preview'} />
            {items.length > 1 && cur > 0 && <button type="button" class="mc-nav prev" onClick={() => setCur(cur - 1)} aria-label="Previous photo"><I n="left" s={18} /></button>}
            {items.length > 1 && cur < items.length - 1 && <button type="button" class="mc-nav next" onClick={() => setCur(cur + 1)} aria-label="Next photo"><I n="right" s={18} /></button>}
          </div>
          <div class="cmp-strip">
            {items.map((x, k) => (
              <span key={k} class={cx('cmp-th', k === cur && 'on')}>
                <button type="button" onClick={() => setCur(k)} aria-label={'Photo ' + (k + 1)}><img class={'f-' + x.filter} src={x.url} alt="" /></button>
                <button type="button" class="cmp-rm" onClick={() => remove(k)} aria-label={'Remove photo ' + (k + 1)}><I n="x" s={12} sw={3} /></button>
              </span>
            ))}
            {items.length < MAX && <button type="button" class="cmp-add" onClick={() => fileRef.current.click()} aria-label="Add more photos"><I n="plus" s={20} /></button>}
          </div>
        </div>
        <div class="cmp-form">
          <div class="lbl">Filter</div>
          <div class="flt" role="radiogroup" aria-label="Filter">
            {FILTERS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={it.filter === f} class={cx('flt-i', it.filter === f && 'on')} onClick={() => patch({ filter: f })}>
                <img class={'f-' + f} src={it.url} alt="" />
                <span>{NAMES[f]}</span>
              </button>
            ))}
          </div>
          <label class="lbl" for="cp-cap">Caption</label>
          <textarea id="cp-cap" class="fld" rows={4} maxLength={2200} placeholder="Write a caption. Use #tags and @mentions." value={caption} onInput={(e) => setCaption(e.target.value)} data-autofocus />
          <div class="count muted">{caption.length}/2,200</div>
          <label class="lbl" for="cp-loc">Location</label>
          <input id="cp-loc" class="fld" maxLength={80} placeholder="Add a place (optional)" value={place} onInput={(e) => setPlace(e.target.value)} />
          <label class="lbl" for="cp-alt">Alt text for this photo</label>
          <input id="cp-alt" class="fld" maxLength={300} placeholder="Describe the photo for people who cannot see it" value={it.alt} onInput={(e) => patch({ alt: e.target.value })} />
          <div class="lbl">Song</div>{music}
          <Audience v={aud} set={setAud} />
          <label class="switch-row"><span>Turn off commenting</span><input type="checkbox" class="switch" checked={off} onChange={(e) => setOff(e.target.checked)} /></label>
          <button type="button" class="btn primary block" disabled={!!busy} onClick={share}>{busy || 'Share'}</button>
        </div>
      </div>
    </Dialog>
  );
}
openers.composer = () => openOverlay(({ close }) => <Composer close={close} />, { label: 'New post', sticky: true });
