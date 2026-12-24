import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, uploadImage, uploadFile } from '../api.js';
import { readVideo } from '../lib/video.js';
import { app, bus, openOverlay, openers, toast, useInfinite } from '../state.js';
import { cx, Img, Media, Avatar, Verified, Spinner, Sentinel } from './common.jsx';
import { Dialog, confirmBox, actionSheet } from './overlays.jsx';
import { resizeImage, readDataUrl } from '../lib/image.js';
import { timeAgo, plural } from '../lib/format.js';
import { StoryArt, Stickers, Words, BGS, textStyle } from './storyart.jsx';
import { Fx } from './fx.jsx';
import { SongChip, playSong, stopSong } from './song.jsx';
import { EmojiPicker } from './emoji.jsx';
import { FONTS, fontCss } from '../state.js';

const SECONDS = 5; // how long each story stays on screen

function StoryViewer({ close, userId, highlightId }) {
  const [group, setGroup] = useState(null); // { user, items, title }
  const [i, setI] = useState(0);
  const [error, setError] = useState(null);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const queue = useRef([userId]);
  const qi = useRef(0);
  const viewed = useRef(new Set());
  const calls = useRef([]);
  const hold = useRef({ timer: 0, held: false });
  const me = app.me;

  async function loadGroup(uid, at = 'first') {
    try {
      const g = highlightId ? await api.highlight({ id: highlightId }) : await api.storiesOf({ userId: uid });
      if (!g.items.length) { if (!highlightId && qi.current < queue.current.length - 1) { qi.current++; return loadGroup(queue.current[qi.current]); } close(); return; }
      const firstUnseen = g.items.findIndex((x) => !x.seen);
      setGroup(g);
      setI(at === 'last' ? g.items.length - 1 : firstUnseen >= 0 ? firstUnseen : 0);
    } catch (e) {
      setError(e);
    }
  }
  useEffect(() => {
    (async () => {
      if (!highlightId) {
        try {
          const t = await api.storiesTray();
          const ids = t.items.map((x) => x.user.id);
          const at = ids.indexOf(userId);
          if (at >= 0) queue.current = ids.slice(at);
        } catch {}
      }
      loadGroup(userId);
    })();
    return () => {
      const ids = [...viewed.current];
      Promise.allSettled(calls.current).then(() => ids.forEach((id) => bus.emit('seen', { userId: id })));
    };
  }, []);

  const items = group ? group.items : [];
  const st = items[i];
  const own = group && group.user.id === me.id;

  // count a story as viewed once it is on screen
  useEffect(() => {
    if (!st || own) return;
    viewed.current.add(group.user.id);
    if (!st.seen) {
      st.seen = true;
      calls.current.push(api.viewStory({ id: st.id }).catch(() => {}));
    }
  }, [st && st.id]);

  useEffect(() => { if (st?.style?.song) playSong(st.style.song, st.id).catch(() => stopSong()); return stopSong; }, [st && st.id]);
  function nextUser() {
    if (highlightId || qi.current >= queue.current.length - 1) return close();
    qi.current++;
    setGroup(null);
    loadGroup(queue.current[qi.current]);
  }
  function next() {
    if (i < items.length - 1) setI(i + 1);
    else nextUser();
  }
  function prev() {
    if (i > 0) setI(i - 1);
    else if (qi.current > 0 && !highlightId) { qi.current--; setGroup(null); loadGroup(queue.current[qi.current], 'last'); }
    else setI(0);
  }
  useEffect(() => {
    const on = (e) => {
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  });

  const down = () => {
    hold.current.held = false;
    hold.current.timer = setTimeout(() => { hold.current.held = true; setPaused(true); }, 220);
  };
  const up = (e) => {
    clearTimeout(hold.current.timer);
    if (hold.current.held) { hold.current.held = false; setPaused(false); return; }
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) prev(); else next();
  };
  async function send(e) {
    e.preventDefault();
    const t = reply.trim();
    if (!t) return;
    try {
      await api.send({ userId: group.user.id, kind: 'story', ref: st.id, text: t });
      setReply('');
      toast('Reply sent');
    } catch (er) {
      toast(er.message, 'error');
    }
  }
  async function react(e) {
    const v = st.react === e ? '' : e; st.react = v || null; setGroup({ ...group });
    try { await api.reactStory({ id: st.id, emoji: v }); if (v) toast('Reaction sent'); } catch (er) { toast(er.message, 'error'); }
  }
  function menu() {
    setPaused(true);
    actionSheet(
      [
        { label: 'Add to highlights', icon: 'star', onClick: () => openers.newHighlight({ preselect: st.id }) },
        {
          label: 'Delete story',
          icon: 'trash',
          danger: true,
          onClick: async () => {
            if (!(await confirmBox({ title: 'Delete this story?', text: 'It disappears for everyone, including from your highlights.', ok: 'Delete', danger: true }))) { setPaused(false); return; }
            try {
              await api.deleteStory({ id: st.id });
              bus.emit('story-posted');
              bus.emit('highlights');
              const rest = items.filter((x) => x.id !== st.id);
              if (!rest.length) return close();
              setGroup({ ...group, items: rest });
              setI(Math.min(i, rest.length - 1));
              setPaused(false);
            } catch (er) { toast(er.message, 'error'); setPaused(false); }
          },
        },
      ],
      'Your story'
    ).promise.then(() => setPaused(false));
  }

  if (error) return (
    <div class="sv"><div class="sv-box sv-msg"><p>{error.message}</p><button type="button" class="btn ghost" onClick={() => close()}>Close</button></div></div>
  );
  if (!group) return <div class="sv"><div class="sv-box sv-msg"><Spinner /></div></div>;
  return (
    <div class={cx('sv', paused && 'paused')}>
      <button type="button" class="sv-x" onClick={() => close()} aria-label="Close stories"><I n="x" s={26} /></button>
      <div class="sv-box">
        <div class="sv-top">
          <div class="seg-row" aria-hidden="true">
            {items.map((x, k) => (
              <span class="seg" key={x.id}>
                {k < i ? <i class="full" /> : k === i ? <i key={group.user.id + x.id} class="run" style={{ animationDuration: (st.media?.type === 'video' && st.media.dur ? st.media.dur + 0.3 : SECONDS) + 's' }} onAnimationEnd={next} /> : null}
              </span>
            ))}
          </div>
          <div class="sv-head">
            <a href={'#/u/' + group.user.username} class="sv-who" onClick={() => close()}>
              <Avatar user={group.user} size={34} />
              <b>{group.user.username}{group.user.verified && <Verified k={group.user.verified} />}</b>
              <span>{highlightId ? group.title : timeAgo(st.at)}</span>
            </a>
            <button type="button" class="sv-pp" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play' : 'Pause'}><I n={paused ? 'play' : 'pause'} s={20} /></button>
            {own && !highlightId && <button type="button" class="sv-pp" onClick={menu} aria-label="More options"><I n="sliders" s={20} /></button>}
            {own && highlightId && <button type="button" class="sv-pp" onClick={() => { close(); openers.newHighlight({ edit: { id: highlightId, title: group.title, ids: items.map((x) => x.id) } }); }} aria-label="Edit highlight"><I n="edit" s={19} /></button>}
            {own && highlightId && <button type="button" class="sv-pp" onClick={async () => { if (await confirmBox({ title: 'Delete this highlight?', text: 'The stories stay in your archive.', ok: 'Delete', danger: true })) { try { await api.deleteHighlight({ id: highlightId }); bus.emit('highlights'); close(); } catch (er) { toast(er.message, 'error'); } } }} aria-label="Delete highlight"><I n="trash" s={20} /></button>}
          </div>
        </div>
        <div class="sv-media" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { clearTimeout(hold.current.timer); setPaused(false); }} role="presentation">
          {st.media ? (
            <>
              <span class="sv-blur"><Img id={st.media.poster || st.media.id} alt="" class={'f-' + (st.media.filter || 'none')} /></span>
              <Media m={st.media} auto paused={paused} alt={st.media.alt || 'Story by ' + group.user.username} class={cx('sv-img', 'f-' + (st.media.filter || 'none'))} />
              {st.style?.fx && <Fx k={st.style.fx} />}{st.text && <p class="sv-cap" style={textStyle(st.style)}><Words text={st.text} s={st.style} /></p>}<Stickers list={st.style?.stickers} />
            </>
          ) : (
            <StoryArt key={st.id} st={st} />
          )}
        </div>
        {st.style?.song && <div class="sv-song"><SongChip s={st.style.song} id={st.id} /></div>}
        <div class="sv-foot">
          {own ? (
            <button type="button" class="sv-seen" onClick={() => { setPaused(true); openers.viewers(st); }}>
              <I n="eye" s={18} /> {st.views ? plural(st.views, 'view') : 'No views yet'}
            </button>
          ) : (
            <><div class="sv-rx">{['❤️', '😂', '😮', '😢', '👏', '🔥'].map((e) => <button key={e} type="button" class={cx(st.react === e && 'on')} aria-pressed={st.react === e} aria-label={'React ' + e} onClick={() => react(e)}>{e}</button>)}</div>
            <form class="sv-reply" onSubmit={send}>
              <input value={reply} placeholder={'Reply to ' + group.user.username} maxLength={500} onInput={(e) => setReply(e.target.value)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} aria-label="Reply to story" />
              {reply.trim() && <button type="submit" class="lnk-btn">Send</button>}
            </form></>
          )}
        </div>
      </div>
    </div>
  );
}
openers.stories = (a) => openOverlay(({ close }) => <StoryViewer userId={a.userId} close={close} />, { kind: 'full', label: 'Stories', sticky: true });
openers.highlight = (a) => openOverlay(({ close }) => <StoryViewer highlightId={a.id} userId={app.me.id} close={close} />, { kind: 'full', label: 'Highlight', sticky: true });

// ---------- new story ----------
const FXN = [['', 'None'], ['snow', 'Snow'], ['lights', 'Festive lights'], ['hearts', 'Hearts'], ['confetti', 'Confetti'], ['stars', 'Stars'], ['fire', 'Fire'], ['bubbles', 'Bubbles']], MVN = [['', 'Still'], ['pop', 'Pop'], ['wave', 'Wave'], ['glow', 'Glow'], ['slide', 'Slide'], ['type', 'Typing']], INK = ['#ffffff', '#0b1020', '#ffd257', '#ff4a8b', '#39e0a4', '#38a8ff', '#c9a4ff', '#ff8a3c'];
function StoryComposer({ close }) {
  const [pic, setPic] = useState(null), [text, setText] = useState(''), [bg, setBg] = useState('g9'), [s, setS] = useState({ stickers: [] }), [tool, setTool] = useState('bg'), [busy, setBusy] = useState(false), file = useRef(), stage = useRef(), set = (o) => setS((x) => ({ ...x, ...o }));
  useEffect(() => stopSong, []);
  async function choose(f) {
    if (!f) return;
    try {
      if (/^video/.test(f.type)) { const v = await readVideo(f); if (v.dur > 60) throw new Error('Story videos can be up to 60 seconds long.'); setPic({ blob: f, video: v, w: v.w, h: v.h, url: await readDataUrl(v.poster) }); return; }
      const r = await resizeImage(f, 1280); setPic({ ...r, url: await readDataUrl(r.blob) });
    } catch (er) { toast(er.message, 'error'); }
  }
  const camera = () => openers.camera({ label: 'Use', done: (x) => choose(x.file || x.blob) });
  function drag(e, i) { // move a sticker with a finger or the mouse; dropping it outside removes it
    e.preventDefault(); const b = stage.current.getBoundingClientRect(), mv = (v) => set({ stickers: s.stickers.map((x, k) => (k === i ? { ...x, x: (v.clientX - b.left) / b.width, y: (v.clientY - b.top) / b.height } : x)) });
    const up = (v) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); const x = (v.clientX - b.left) / b.width, y = (v.clientY - b.top) / b.height; if (x < -0.02 || y < -0.02 || x > 1.02 || y > 1.02) setS((o) => ({ ...o, stickers: o.stickers.filter((_, k) => k !== i) })); }; addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  const [hours, setHours] = useState(24);
  const ready = pic || text.trim() || s.stickers.length;
  async function share() {
    setBusy(true); stopSong();
    try {
      const o = { text, style: { ...s, song: undefined }, song: s.song, hours };
      if (pic) { const poster = pic.video && (await uploadImage(pic.video.poster, pic.video.pw, pic.video.ph)).id, up = pic.video ? await uploadFile(pic.blob, { kind: 'video', w: pic.w, h: pic.h, dur: pic.video.dur }) : await uploadImage(pic.blob, pic.w, pic.h); await api.createStory({ ...o, media: { id: up.id, poster, alt: '' } }); } else await api.createStory({ ...o, bg });
      bus.emit('story-posted'); close(); toast('Added to your story');
    } catch (er) { toast(er.message, 'error'); setBusy(false); }
  }
  const row = (list, k) => <div class="opt-r">{list.map(([v, l]) => <button key={v} type="button" class={cx((s[k] || '') === v && 'on')} aria-pressed={(s[k] || '') === v} onClick={() => set({ [k]: v })}>{l}</button>)}</div>;
  return (
    <Dialog wide title="New story" close={close} footer={null}>
      <input ref={file} type="file" accept="image/*,video/*" hidden onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
      <div class="sd"><div class={cx('sd-s', !pic && 'sv-text', !pic && bg)} ref={stage}>
          {pic && <><img class="sd-b" src={pic.url} alt="" /><img class="sd-i" src={pic.url} alt="Story preview" /></>}{s.fx && <Fx key={s.fx} k={s.fx} />}
          <textarea class={cx(s.move && s.move !== 'wave' && 'mv-' + s.move)} style={textStyle(s)} maxLength={200} rows={3} placeholder="Type something" value={text} onInput={(e) => setText(e.target.value)} aria-label="Story text" data-autofocus /><Stickers list={s.stickers} onDown={drag} />{s.song && <div class="sv-song"><SongChip s={s.song} id="draft" /></div>}</div>
        <div class="sd-t"><div class="row-btns"><button type="button" class="btn ghost" onClick={camera}><I n="camera" s={18} /> Camera</button><button type="button" class="btn ghost" onClick={() => file.current.click()}><I n="image" s={18} /> Photo or video</button>{pic && <button type="button" class="btn ghost" onClick={() => setPic(null)}>Remove photo</button>}</div>
          <div class="sd-m" role="tablist">{[['bg', 'palette', 'Colour'], ['font', 'type', 'Font'], ['move', 'bolt', 'Motion'], ['fx', 'spark', 'Effects'], ['stk', 'smile', 'Stickers'], ['song', 'music', 'Song']].map(([k, ic, l]) => <button key={k} type="button" role="tab" aria-selected={tool === k} class={cx(tool === k && 'on')} onClick={() => setTool(k)}><I n={ic} s={20} />{l}</button>)}</div>
          {tool === 'bg' && <>{!pic && <><div class="lbl">Background</div><div class="bgpick left">{BGS.map((b) => <button key={b} type="button" aria-label={'Background ' + b.slice(1)} class={cx('bgdot', b, bg === b && 'on')} onClick={() => setBg(b)} />)}</div></>}<div class="lbl">Text colour</div><div class="bgpick left">{INK.map((c) => <button key={c} type="button" class={cx('bgdot', (s.color || '#ffffff') === c && 'on')} style={{ background: c }} aria-label={'Text colour ' + c} onClick={() => set({ color: c })} />)}</div><div class="lbl">Text position</div>{row([['left', 'Left'], ['', 'Middle'], ['right', 'Right']], 'align')}</>}
          {tool === 'font' && <div class="font-r">{Object.entries(FONTS).map(([k, [l]]) => <button key={k} type="button" class={cx((s.font || 'figtree') === k && 'on')} style={{ fontFamily: fontCss(k) }} onClick={() => set({ font: k })}>{l}</button>)}</div>}
          {tool === 'move' && row(MVN, 'move')}{tool === 'fx' && row(FXN, 'fx')}
          {tool === 'stk' && <><p class="muted small">Tap to add. Drag it on the story, or drag it off to remove it.</p><EmojiPicker onPick={(e) => s.stickers.length < 12 && set({ stickers: [...s.stickers, { e, x: 0.3 + Math.random() * 0.4, y: 0.2 + Math.random() * 0.25, s: 1.3 }] })} /></>}
          {tool === 'song' && <div class="row-btns"><button type="button" class="btn ghost" onClick={() => openers.pickSong((x) => set({ song: x }))}><I n="music" s={18} /> {s.song ? 'Change the song' : 'Choose a song'}</button>{s.song && <button type="button" class="btn ghost" onClick={() => set({ song: null })}>Remove</button>}</div>}
          <div class="lbl">Stays for</div><div class="opt-r" role="radiogroup" aria-label="Stays for">{[[24, '24 hours'], [48, '2 days'], [72, '3 days']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={hours === v} class={cx(hours === v && 'on')} onClick={() => (v > 24 && !app.me.pro ? toast('Longer stories come with Cench Pro.') : setHours(v))}>{v > 24 && !app.me.pro && <I n="crown" s={14} />} {l}</button>)}</div>
          <button type="button" class="btn primary block sd-go" disabled={!ready || busy} onClick={share}>{busy ? 'Sharing' : 'Share to your story'}</button></div></div>
    </Dialog>
  );
}
openers.storyComposer = () => openOverlay(({ close }) => <StoryComposer close={close} />, { label: 'New story', sticky: true });

// ---------- new highlight ----------
function NewHighlight({ close, preselect, edit }) {
  const L = useInfinite((cur) => api.archive({ before: cur }), []);
  const [sel, setSel] = useState(edit ? edit.ids : preselect ? [preselect] : []);
  const [title, setTitle] = useState(edit ? edit.title : '');
  const [busy, setBusy] = useState(false);
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  async function make() {
    setBusy(true);
    try {
      await (edit ? api.updateHighlight({ id: edit.id, title, storyIds: sel }) : api.createHighlight({ title, storyIds: sel }));
      bus.emit('highlights');
      close();
      toast(edit ? 'Highlight saved' : 'Highlight added to your profile');
    } catch (e) { toast(e.message, 'error'); setBusy(false); }
  }
  return (
    <Dialog title={edit ? 'Edit highlight' : 'New highlight'} close={close} footer={
      <div class="hl-foot">
        <input class="fld" maxLength={24} placeholder="Highlight name" value={title} onInput={(e) => setTitle(e.target.value)} aria-label="Highlight name" />
        <button type="button" class="btn primary" disabled={!sel.length || busy} onClick={make}>{edit ? 'Save' : 'Add'}</button>
      </div>
    }>
      <p class="muted pad">Choose stories to keep on your profile. They stay there after 24 hours.</p>
      <div class="arch">
        {L.items.map((s) => (
          <button key={s.id} type="button" class={cx('arch-i', sel.includes(s.id) && 'on')} aria-pressed={sel.includes(s.id)} onClick={() => toggle(s.id)} aria-label={'Story from ' + timeAgo(s.at) + ' ago'}>
            {s.media ? <Img id={s.media.poster || s.media.id} alt="" class={'f-' + (s.media.filter || 'none')} /> : <span class={cx('arch-bg', s.bg)}>{s.text.slice(0, 40)}</span>}
            <span class="arch-ck"><I n="check" s={14} sw={3} /></span>
          </button>
        ))}
      </div>
      <Sentinel L={L} empty={<p class="muted pad">You have not shared any stories yet.</p>} />
    </Dialog>
  );
}
openers.newHighlight = (a = {}) => openOverlay(({ close }) => <NewHighlight close={close} preselect={a.preselect} edit={a.edit} />, { label: 'Highlight' });
