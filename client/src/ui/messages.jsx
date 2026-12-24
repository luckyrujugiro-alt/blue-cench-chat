import { useState, useEffect, useRef, useLayoutEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, wsSend, kv } from '../api.js';
import { app, bus, useBus, useLoad, openOverlay, openers, open, toast, go, openPost } from '../state.js';
import { queue, pendingFor, retryItem, dropItem, outbox } from '../outbox.js';
import { worn } from '../lib/look.js';
import { wallOf } from './walls.js';
import { cx, Img, Mark, Mood, nm, ProTag, Avatar, StoryAvatar, Verified, Spinner, Empty, ErrorBox, useDebounced, copyText } from './common.jsx';
import { Dialog, actionSheet, confirmBox } from './overlays.jsx';
import { resizeImage } from '../lib/image.js';
import { readVideo } from '../lib/video.js';
import { Rich, plain } from '../lib/rich.jsx';
import { TONES } from '../lib/sound.js';
import { timeAgo, clock, dayLabel } from '../lib/format.js';
import { EmojiPicker, QUICK, used } from './emoji.jsx';
import { Recorder, VoicePlayer, mmss, mediaProblem } from './voice.jsx';
import { TypingPill } from './typing.jsx';
import { GiftArt, GIFTS } from './gifts.jsx';
import { DropCard, FileIcon, getDrop, sendDrop, sizeText } from './dropcard.jsx';
import { SongChip } from './song.jsx';
import { TickArt } from './tick.jsx';
import { textStyle, BGS } from './storyart.jsx';
import { CallRows } from './callui.jsx';
import { FONTS, fontCss, pref } from '../state.js';
import './group.jsx';
import { CardBody, newCardSheet } from './cards.jsx';
import { EFFECTS, sendLater, remindMe, exportChat, canSpeak, speak, bigText, sum, COMMANDS } from './tools.jsx';

const err = (e) => toast(e.message, 'error');
export const convName = (c) => (c.kind === 'group' ? c.title : c.user?.name || 'Deleted account');
export const convFace = (c) => (c.kind === 'group' ? { name: c.title, username: c.title || 'group', avatar: c.photo } : c.user);
openers.chatWith = async (u) => { try { go('#/messages/' + (await api.openDm({ userId: u.id })).id); } catch (e) { err(e); } };

// ---------- notes (a short line that lasts a day) ----------
openers.noteDialog = (n) => { const current = n?.text, was = n?.audience, look = n?.style; return openOverlay(({ close }) => {
  const [t, setT] = useState(current || ''), [busy, setBusy] = useState(false), [aud, setAud] = useState(was || 'followers'), [st, setSt] = useState(look || {});
  const save = async (e) => { e.preventDefault(); if (!t.trim()) return; setBusy(true); try { await api.setNote({ text: t, audience: aud, style: st, song: st.song }); bus.emit('note'); close(); toast('Note shared for 24 hours'); } catch (er) { err(er); setBusy(false); } };
  return (
    <Dialog title="Your note" close={close}>
      <form class="form" onSubmit={save}>
        <p class="muted">Share a short thought. It disappears after 24 hours.</p>
        <input class="fld" maxLength={60} value={t} placeholder="What's on your mind?" onInput={(e) => setT(e.target.value)} data-autofocus aria-label="Note" />
        <div class="count muted">{t.length}/60</div>
        <div class={cx('note-p', st.bg)} style={textStyle(st)}>{t || 'Your note'}</div>
        <div class="lbl">Colour</div><div class="bgpick left">{['', ...BGS].map((b) => <button key={b} type="button" class={cx('bgdot', b || 'nb', (st.bg || '') === b && 'on')} aria-label={b ? 'Colour ' + b.slice(1) : 'Standard'} onClick={() => setSt({ ...st, bg: b || undefined })} />)}</div>
        <div class="lbl">Font</div><div class="font-r">{Object.entries(FONTS).map(([k, [l]]) => <button key={k} type="button" class={cx((st.font || 'figtree') === k && 'on')} style={{ fontFamily: fontCss(k) }} onClick={() => setSt({ ...st, font: k })}>{l}</button>)}</div>
        <button type="button" class="btn ghost sm" onClick={() => open('pickSong', (s) => setSt((x) => ({ ...x, song: s })))}><I n="music" s={16} /> {st.song ? st.song.title : 'Add a song'}</button>
        <div class="seg-tabs" role="radiogroup" aria-label="Who can see your note">{[['followers', 'My followers'], ['mutual', 'People I follow back']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={aud === k} class={cx('tab', aud === k && 'on')} onClick={() => setAud(k)}>{l}</button>)}</div>
        <div class="row-btns"><button type="submit" class="btn primary" disabled={!t.trim() || busy}>Share</button>
          {current && <button type="button" class="btn ghost danger-t" onClick={async () => { try { await api.deleteNote(); bus.emit('note'); close(); } catch (er) { err(er); } }}>Delete note</button>}</div>
      </form>
    </Dialog>
  );
}, { label: 'Your note' }); };

openers.replyNote = (x) => openOverlay(({ close }) => {
  const [t, setT] = useState(''), send = async (e) => { e.preventDefault(); if (!t.trim()) return; try { const m = await api.send({ userId: x.user.id, kind: 'note', text: t }); close(); toast('Reply sent'); go('#/messages/' + m.convId); } catch (er) { err(er); } };
  return <Dialog title={'Note from ' + x.user.name} close={close}><form class="form" onSubmit={send}><blockquote class={cx('note-q', x.style?.bg)} style={textStyle(x.style)}>{x.text}</blockquote>{x.style?.song && <SongChip s={x.style.song} id={'n' + x.user.id} />}<input class="fld" maxLength={500} value={t} placeholder={'Reply to ' + x.user.name} onInput={(e) => setT(e.target.value)} data-autofocus aria-label="Reply" /><button type="submit" class="btn primary" disabled={!t.trim()}>Send</button></form></Dialog>;
}, { label: 'Note' });
// One person opens a chat. Two or more become a group at once.
openers.newMessage = () => openOverlay(({ close }) => {
  const [q, setQ] = useState(''), [sel, setSel] = useState([]), [busy, setBusy] = useState(false), dq = useDebounced(q.trim(), 250);
  const R = useLoad(async () => (dq ? (await api.search({ q: dq })).users : (await api.following({ userId: app.me.id })).items), [dq]);
  const flip = (u) => setSel((s) => (s.some((x) => x.id === u.id) ? s.filter((x) => x.id !== u.id) : [...s, u]));
  const start = async () => { setBusy(true); try { if (sel.length === 1) { close(); return openers.chatWith(sel[0]); } const r = await api.createGroup({ title: [app.me, ...sel].map((u) => u.name.split(' ')[0]).slice(0, 4).join(', ').slice(0, 60), about: '', members: sel.map((u) => u.id) }); close(); go('#/messages/' + r.id); toast('Group made. Tap its name to change the name and photo.'); } catch (e) { err(e); setBusy(false); } };
  return (
    <Dialog title="New message" close={close} footer={sel.length > 0 && <button type="button" class="btn primary block" disabled={busy} onClick={start}>{sel.length === 1 ? 'Chat with ' + sel[0].name.split(' ')[0] : 'Start a group with ' + sel.length + ' people'}</button>}>
      <button type="button" class="sheet-i" onClick={() => { close(); open('dialPad'); }}><I n="hash" s={20} /><span>Use a Cench number</span></button>
      <button type="button" class="sheet-i" onClick={() => { close(); api.selfChat().then((r) => go('#/messages/' + r.id), err); }}><I n="bookmark" s={20} /><span>My notes, a chat with yourself</span></button>
      <button type="button" class="sheet-i" onClick={() => { close(); open('newGroup'); }}><I n="users" s={20} /><span>New group with a name and photo</span></button>
      <div class="dlg-search"><I n="search" s={18} /><input type="search" placeholder="Search people" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search people" data-autofocus /></div>
      {sel.length > 0 && <div class="sel-r">{sel.map((u) => <button type="button" key={u.id} onClick={() => flip(u)} aria-label={'Remove ' + u.name}><Avatar user={u} size={44} /><i><I n="x" s={11} sw={3} /></i></button>)}</div>}
      <div class="ulist">
        {R.data && R.data.map((u) => { const on = sel.some((x) => x.id === u.id); return <button key={u.id} type="button" class="urow-main pick" aria-pressed={on} onClick={() => flip(u)}><Avatar user={u} size={44} /><span class="urow-t"><b class="uname">{u.username}{u.verified && <Verified k={u.verified} />}</b><span class="muted">{u.name}</span></span><i class={cx('tickb', on && 'on')}>{on && <I n="check" s={13} sw={3} />}</i></button>; })}
        {!R.data && !R.error && <Spinner />}{R.error && <ErrorBox error={R.error} retry={R.reload} />}
        {R.data && !R.data.length && <p class="muted pad">{dq ? 'No one found.' : 'Search for someone to message.'}</p>}
      </div>
    </Dialog>
  );
}, { label: 'New message' });

// ---------- the list on the left ----------
function Notes({ N }) {
  const items = N.data ? N.data.items : [], mine = items.find((x) => x.user.id === app.me.id);
  return (
    <div class="notes" role="list" aria-label="Notes">
      <div class="note-i" role="listitem"><button type="button" class={cx('note-b', mine ? 'mine' : 'prompt', mine?.style?.bg)} onClick={() => openers.noteDialog(mine)} style={textStyle(mine?.style)}>{mine ? mine.text : 'Share a note'}</button><Avatar user={app.me} size={56} /><span class="note-n">Your note</span></div>
      {items.filter((x) => x !== mine).map((x) => <div class="note-i" role="listitem" key={x.user.id}><button type="button" class={cx('note-b', x.style?.bg)} style={textStyle(x.style)} onClick={() => openers.replyNote(x)}>{x.style?.song && '♪ '}{x.text}</button><button type="button" class="av-btn" onClick={() => openers.replyNote(x)} aria-label={'Reply to ' + x.user.username}><Avatar user={x.user} size={56} /></button><span class="note-n">{x.user.username}</span></div>)}
    </div>
  );
}
function convMenu(c) {
  const set = (o, t) => api.setConv({ id: c.id, ...o }).then(() => { toast(t); bus.emit('evt', { t: 'conv', conv: c.id }); }, err);
  actionSheet([
    { label: c.pinned ? 'Unpin chat' : 'Pin chat', icon: 'tack', onClick: () => set({ pinned: !c.pinned }, c.pinned ? 'Unpinned' : 'Pinned to the top') },
    c.muted ? { label: 'Unmute', icon: 'bell', onClick: () => set({ mute: 0 }, 'Notifications are on') } : { label: 'Mute', icon: 'mute', onClick: () => actionSheet([['8 hours', 288e5], ['1 week', 6048e5], ['Always', 'always']].map(([l, v]) => ({ label: l, onClick: () => set({ mute: v }, 'Muted') })), 'Mute notifications for') },
    { label: c.archived ? 'Move out of archive' : 'Archive', icon: 'archive', onClick: () => set({ archived: !c.archived }, c.archived ? 'Back in your chats' : 'Archived') },
    { label: c.kind === 'group' ? 'Clear messages' : 'Delete chat', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: c.kind === 'group' ? 'Clear this chat?' : 'Delete this chat?', text: 'The messages disappear for you only. Other people keep their copy.', ok: c.kind === 'group' ? 'Clear' : 'Delete', danger: true })) { await set({ clear: true }, 'Done'); kv.set('msgs:' + c.id, null); if (c.kind === 'dm') go('#/messages'); else bus.emit('cleared', c.id); } } },
  ], convName(c));
}
openers.convMenu = convMenu;
function ConvList({ C, N, active, start = '' }) {
  const [q, setQ] = useState(''), [arch, setArch] = useState(false), [only, setOnly] = useState(start), [typ, setTyp] = useState({}), [filt, setFilt] = useState(false), [un, setUn] = useState(false);
  useEffect(() => setOnly(start), [start]);
  useBus('evt', (e) => { if (e.t === 'typing') { setTyp((t) => ({ ...t, [e.conv]: Date.now() })); setTimeout(() => setTyp((t) => (Date.now() - (t[e.conv] || 0) > 3900 ? { ...t, [e.conv]: 0 } : t)), 4000); } if (e.t === 'msg') setTyp((t) => ({ ...t, [e.conv]: 0 })); });
  const t = q.trim().toLowerCase(), old = (C.data || []).filter((c) => c.archived), items = (C.data || []).filter((c) => (t || !!c.archived === arch) && (!un || c.unread > 0) && (!only || c.kind === only)).filter((c) => !t || convName(c).toLowerCase().includes(t) || (c.user?.username || '').includes(t));
  const tot = (k) => (C.data || []).filter((c) => !c.archived && c.unread > 0 && (!k || c.kind === k)).length;
  return (
    <aside class="m-list">
      <header class="m-head">{arch && <button type="button" class="ibtn" onClick={() => setArch(false)} aria-label="Back to chats"><I n="left" /></button>}<h1>{arch ? 'Archive' : 'Messages'}</h1><button type="button" class={cx('ibtn', filt && 'on')} onClick={() => setFilt(!filt)} aria-expanded={filt} aria-label="Search and filter chats"><I n="sliders" s={20} /></button><button type="button" class="ibtn" onClick={() => openers.newMessage()} aria-label="New message"><I n="edit" /></button></header>
      {!arch && <div class="m-tabs" role="tablist">{[['', 'All'], ['dm', 'Direct'], ['group', 'Groups'], ['call', 'Calls']].map(([k, l]) => { const n = k === 'call' ? 0 : tot(k); return <button key={k} type="button" role="tab" class={cx(only === k && 'on')} aria-selected={only === k} onClick={() => setOnly(k)}>{l}{n > 0 && <i>{n}</i>}</button>; })}</div>}
      {!arch && (filt || matchMedia('(max-width:767px)').matches) && <Notes N={N} />}
      {filt && <div class="dlg-search m-find"><I n="search" s={16} /><input type="search" placeholder="Search chats" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search chats" /></div>}
      {filt && !arch && <div class="pills"><button type="button" class={cx('pill', un && 'on')} aria-pressed={un} onClick={() => setUn(!un)}>Unread only</button></div>}
      {only === 'call' && !arch ? <div class="convs"><CallRows small /></div> : <div class="convs">
        {C.error && !C.data && <ErrorBox error={C.error} retry={C.reload} />}
        {!C.data && !C.error && <Spinner />}
        {items.map((c) => (
          <a key={c.id} class={cx('conv', active === c.id && 'on', c.unread > 0 && 'unread')} href={'#/messages/' + c.id} onContextMenu={(e) => { e.preventDefault(); convMenu(c); }}>
            <span class="pos"><Avatar user={convFace(c)} size={56} />{c.user?.online && <i class="on-dot" role="img" aria-label="Online" />}</span>
            <span class="conv-t"><b><span class={nm(c.user)}>{convName(c)}</span>{c.user?.verified && <Verified k={c.user?.verified} />}<ProTag u={c.user} s={14} /><Mood u={c.user} /></b><span class="conv-p">{typ[c.id] ? <em>typing...</em> : <>{c.mine && c.preview ? 'You: ' : c.by ? c.by + ': ' : ''}{plain(c.preview)}</>}</span></span>
            <span class="conv-r"><time>{timeAgo(c.lastAt)}</time><span class="conv-i">{c.muted && <I n="mute" s={14} />}{c.pinned && <I n="tack" s={14} />}{c.unread > 0 && <i class={cx('num', c.muted && 'dim')} aria-label={c.unread + ' unread'}>{c.unread > 99 ? '99+' : c.unread}</i>}</span></span>
          </a>
        ))}
        {C.data && !C.data.length && <Empty icon="chat" title="No messages yet" text="Find a friend and say hello, or start a group."><button type="button" class="btn primary" onClick={() => openers.newMessage()}>Send a message</button></Empty>}
        {C.data && C.data.length > 0 && !items.length && <p class="muted pad">{t ? 'No chat with that name.' : only || un ? 'Nothing here.' : arch ? 'Your archive is empty.' : 'All your chats are in the archive.'}</p>}
        {old.length > 0 && !arch && !t && <button type="button" class="conv arch-b" onClick={() => setArch(true)}><span class="tag-ic"><I n="archive" s={21} /></span><span class="conv-t"><b>Archive</b><span class="conv-p">{old.length === 1 ? '1 chat' : old.length + ' chats'}</span></span>{old.some((c) => c.unread) && <i class="num dim">{old.filter((c) => c.unread).length}</i>}</button>}
      </div>}
    </aside>
  );
}

// ---------- looking at photos and videos ----------
openers.viewMedia = ({ m, name }) => openOverlay(({ close }) => (
  <div class="lb" onClick={(e) => e.target === e.currentTarget && close()}>
    <div class="lb-t"><span>{name}, {dayLabel(m.at)} {clock(m.at)}</span><a class="ibtn" href={'/media/' + m.data.media.id + '?download'} download aria-label="Save to this device"><I n="download" /></a><button type="button" class="ibtn" onClick={() => close()} aria-label="Close"><I n="x" /></button></div>
    {m.kind === 'video' ? <video src={'/media/' + m.data.media.id} poster={m.data.media.poster ? '/media/' + m.data.media.poster : undefined} controls autoplay playsInline /> : <img src={'/media/' + m.data.media.id} alt="" />}
    {m.text && <p>{m.text}</p>}
  </div>
), { kind: 'full', label: 'Media' });

// ---------- one message ----------
function Body({ m, group }) {
  const d = m.data || {}, md = d.media, cap = m.text ? <span class="bub-t"><Rich text={m.text} fmt /></span> : null, ratio = md && md.w ? { aspectRatio: Math.min(1.9, Math.max(0.6, md.w / md.h)) } : undefined;
  if (d.once) { const mine = m.from.id === app.me.id; return md && !mine && !m.temp ? <button type="button" class="once" onClick={() => openOnce(m)}><I n="eye" s={20} /><span><b>{m.kind === 'video' ? 'Video' : 'Photo'} for one look</b><small>Tap to open. Then it is gone.</small></span></button> : <span class="once off"><I n={d.opened ? 'slash' : 'eye'} s={20} /><span><b>{m.kind === 'video' ? 'Video' : 'Photo'} for one look</b><small>{d.opened ? 'Opened' : m.temp ? 'Sending' : 'Not opened yet'}</small></span></span>; }
  if (m.kind === 'card') return m.temp || !d.type ? <span class="bub-t">Sending</span> : <CardBody d={d} me={app.me.id} name={(u) => (u === app.me.id ? 'You' : group?.find((x) => x.id === u)?.name || 'Someone')} act={(v) => api.cardAct({ id: m.id, v }).catch(err)} />;
  if (m.kind === 'image') return <>{<button type="button" class="bub-pic" style={ratio} onClick={() => openers.viewMedia({ m, name: m.from.name })} aria-label="Open photo"><img src={m.url || '/media/' + md.id} alt="Photo" loading="lazy" /></button>}{cap}</>;
  if (m.kind === 'video') return <>{<button type="button" class="bub-pic" style={ratio} onClick={() => openers.viewMedia({ m, name: m.from.name })} aria-label="Play video">{(m.url || md.poster) ? <img src={m.url || '/media/' + md.poster} alt="Video" loading="lazy" /> : <span class="img-ph" />}<span class="play"><I n="play" s={26} fill /></span>{md?.dur > 0 && <span class="len">{mmss(md.dur)}</span>}</button>}{cap}</>;
  if (m.kind === 'voice') return <VoicePlayer src={m.url || '/media/' + md.id} dur={d.dur} peaks={d.peaks} id={m.id} />;
  if (m.kind === 'gift') return <><button type="button" class="bub-gift" onClick={() => bus.emit('gift', { k: d.gift, name: m.from.id === app.me.id ? 'You' : m.from.name })} aria-label={'Gift: ' + GIFTS[d.gift]?.[1]}><GiftArt k={d.gift} /><b>{GIFTS[d.gift]?.[1] || 'Gift'}</b></button>{cap}</>;
  if (m.kind === 'drop') return <DropCard id={m.id} f={d} mine={m.from.id === app.me.id} who={m.from.name} start={() => getDrop(m)} />;
  if (m.kind === 'file') return <a class="bub-file" href={md ? '/media/' + md.id + '?download' : undefined} download={d.name}><FileIcon name={d.name} /><span><b>{d.name}</b><small>{sizeText(d.size || 0)}</small></span>{md && <I n="download" s={18} />}</a>;
  if (m.kind === 'sticker') return <span class="stk">{m.text}</span>;
  if (m.kind === 'location') return <a class="bub-file" href={`https://www.openstreetmap.org/?mlat=${d.lat}&mlon=${d.lng}#map=16/${d.lat}/${d.lng}`} target="_blank" rel="noopener noreferrer"><I n="pin" s={26} /><span><b>Location</b><small>{d.lat}, {d.lng}. Open the map</small></span></a>;
  if (m.kind === 'post') return m.post ? <a class="bub-post" href={'#/p/' + m.post.id} onClick={(e) => { e.preventDefault(); openPost(m.post.id); }}>{m.post.media && <Img id={m.post.media.poster || m.post.media.id} alt="" class={'f-' + (m.post.media.filter || 'none')} />}<span><b>{m.post.user.username}</b>{m.post.caption || 'Photo'}</span></a> : <span class="bub-gone">This post is not available.</span>;
  if (m.kind === 'story') { const s = m.story; return <><span class="bub-story">{s && !s.expired && s.media ? <Img id={s.media.poster || s.media.id} alt="" /> : s && !s.expired ? <span class={cx('bub-sbg', s.bg)}>{(s.text || '').slice(0, 30)}</span> : <span class="bub-sbg gone">Story expired</span>}<em>{m.from.id === app.me.id ? 'You replied to a story' : 'Replied to your story'}</em></span>{cap}</>; }
  if (m.kind === 'note') return <><span class="note-q">{d.note}<em>{m.from.id === app.me.id ? 'You replied to a note' : 'Replied to your note'}</em></span>{cap}</>;
  const only = [...m.text].length <= 8 && /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\s]+$/u.test(m.text);
  if (d.fx === 'ink') return <Ink><Rich text={m.text} fmt /></Ink>;
  return <span class={cx('bub-t', only && 'jumbo')}><Rich text={m.text} fmt /></span>;
}
function Ink({ children }) { const [on, setOn] = useState(false); return <span class={cx('bub-t ink', on && 'on')} role="button" tabIndex={0} aria-label={on ? undefined : 'Hidden message. Tap to read'} onClick={() => setOn(!on)} onKeyDown={(e) => e.key === 'Enter' && setOn(!on)}>{children}</span>; }
// The picture is fetched first, then the server deletes it, then it is shown until the window closes.
async function openOnce(m) { try { const r = await fetch('/media/' + m.data.media.id); if (!r.ok) throw new Error('This was already opened.'); const b = await r.blob(); await api.openOnce({ id: m.id }); const u = URL.createObjectURL(b); openOverlay(({ close }) => <div class="lb" onContextMenu={(e) => e.preventDefault()}><div class="lb-t"><span>For one look. It is gone when you close this.</span><button type="button" class="ibtn" onClick={() => close()} aria-label="Close"><I n="x" /></button></div>{m.kind === 'video' ? <video src={u} autoplay controls controlsList="nodownload" playsInline /> : <img src={u} alt="" draggable={false} />}</div>, { kind: 'full', label: 'For one look' }).promise.then(() => URL.revokeObjectURL(u)); } catch (e) { err(e); } }
const RICH = new Set(['image', 'video', 'post', 'story']);
const Face = ({ u }) => <a class="bub-face" href={'#/u/' + u.username} aria-label={u.username}><Avatar user={u} size={40} /></a>;
function callLine(m) { const d = m.data, mine = m.from.id === app.me.id, v = d.kind === 'video' ? 'video call' : 'voice call'; if (d.status === 'ended') return { t: (d.kind === 'video' ? 'Video call' : 'Voice call') + ', ' + mmss(d.dur), miss: false }; return mine ? { t: { declined: 'Call declined', busy: 'Busy', cancelled: 'Call cancelled' }[d.status] || 'No answer', miss: false } : { t: 'Missed ' + v, miss: true }; }

function Bubble({ m, c, first, last, tick, act, jump, hot, reply }) {
  const mine = m.from.id === app.me.id, group = c.kind === 'group', timer = useRef(0);
  const menu = () => act(m), rx = m.reactions || [];
  const heart = () => m.deleted || api.react({ id: m.id, emoji: rx.some((r) => r.emoji === '❤️' && r.users.includes(app.me.id)) ? '' : '❤️' }).catch(err), sw = useRef(null);
  const press = { onDblClick: (e) => { if (!e.target.closest('button,a,input')) { getSelection()?.removeAllRanges(); heart(); } }, onContextMenu: (e) => { if (e.target.closest('a')) return; e.preventDefault(); menu(); }, onTouchStart: (e) => { timer.current = setTimeout(menu, 480); sw.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, el: e.currentTarget }; }, onTouchEnd: () => { clearTimeout(timer.current); const s = sw.current; if (s) { s.el.style.transform = ''; if (s.d > 56) reply(m); } sw.current = null; }, onTouchMove: (e) => { clearTimeout(timer.current); const s = sw.current; if (!s) return; const dx = e.touches[0].clientX - s.x, dy = Math.abs(e.touches[0].clientY - s.y); if (!s.d && dy > 12) { sw.current = null; return; } if (dx > 14) { s.d = Math.min(80, dx); s.el.style.transform = `translateX(${s.d * 0.7}px)`; } } };
  if (m.deleted) return <div class={cx('bub', mine ? 'mine' : 'theirs')}>{!mine && <span class="bub-av" />}<div class="bub-in gone"><I n="slash" s={14} /> Message deleted</div></div>;
  return (
    <div class={cx('bub', mine ? 'mine' : 'theirs', RICH.has(m.kind) && 'rich', m.kind === 'sticker' && 'bare', m.temp && 'temp', m.failed && 'fail', m.data?.ann && 'is-ann', m.kind === 'card' && 'is-card', m.data?.fx && 'fx-' + m.data.fx, worn(mine ? app.me : m.from, 'bub') && 'pbub pb-' + worn(mine ? app.me : m.from, 'bub'), first && 'first', last && 'last', hot && 'hot')} id={'m' + m.id}>
      {!mine && <span class="bub-av">{last && <Face u={m.from} />}</span>}
      <div class="bub-col">
        <div class="bub-in" {...(m.temp ? {} : press)}>
          {group && !mine && first && <a class="bub-n" href={'#/u/' + m.from.username}><span class={nm(m.from)}>{m.from.name}</span><Mood u={m.from} /></a>}
          {m.data?.ann && <span class="bub-f ann-l"><I n="horn" s={13} /> Announcement</span>}
          {m.data?.fwd && <span class="bub-f"><I n="forward" s={13} /> Forwarded</span>}
          {m.reply && <button type="button" class="bub-r" onClick={() => jump(m.reply.id)}><b>{m.reply.from === app.me.username ? 'You' : m.reply.from || 'Deleted account'}</b><span>{m.reply.deleted ? 'Message deleted' : plain(m.reply.text) || { image: 'Photo', video: 'Video', voice: 'Voice note', file: 'File', location: 'Location', post: 'Post', sticker: 'Sticker', gift: 'Gift', card: 'Card', drop: 'Large file' }[m.reply.kind] || 'Message'}</span></button>}
          <Body m={m} group={c.members} />
          <span class="bub-x">{m.pinned && <I n="tack" s={11} />}{m.expires > 0 && <I n="clock" s={11} />}{m.edited > 0 && 'edited '}{clock(m.at)}{mine && tick}</span>
        </div>
        {rx.length > 0 && <div class="rx">{rx.map((r) => <button key={r.emoji} type="button" class={cx(r.users.includes(app.me.id) && 'on')} onClick={() => api.react({ id: m.id, emoji: r.users.includes(app.me.id) ? '' : r.emoji }).catch(err)} aria-label={r.emoji + ' ' + r.users.length} title={r.users.map((u) => c.members.find((x) => x.id === u)?.name || 'Someone').join(', ')}>{r.emoji}{r.users.length > 1 && <b>{r.users.length}</b>}</button>)}</div>}
        {m.failed && <div class="bub-e">{m.failed} <button type="button" class="lnk-btn" onClick={() => retryItem(m.clientId)}>Try again</button> <button type="button" class="lnk-btn quiet" onClick={() => dropItem(m.clientId)}>Delete</button></div>}
      </div>
      {!m.temp && <button type="button" class="bub-m" onClick={menu} aria-label="Message options"><I n="more" s={16} /></button>}
      {mine && <span class="bub-av me">{last && <Face u={app.me} />}</span>}
    </div>
  );
}
const Tick = TickArt;

// ---------- what you can do with a message ----------
function messageMenu(m, c, { reply, edit }) {
  const mine = m.from.id === app.me.id, rank = { member: 0, moderator: 1, admin: 2, owner: 3 }, their = c.members.find((x) => x.id === m.from.id), canMod = c.kind === 'group' && rank[c.role] > 0 && rank[c.role] > rank[their?.role || 'member'];
  const react = (e, close) => { used(e); close(); api.react({ id: m.id, emoji: (m.reactions || []).some((r) => r.emoji === e && r.users.includes(app.me.id)) ? '' : e }).catch(err); };
  const blocked = c.kind === 'dm' && c.blocked;
  openOverlay(({ close }) => {
    const [more, setMore] = useState(false);
    const it = (label, icon, fn, danger) => <button type="button" class={cx('sheet-i', danger && 'danger')} onClick={() => { close(); fn(); }}><I n={icon} s={20} /><span>{label}</span></button>;
    return (
      <div class="dlg sheet">
        {!blocked && m.kind !== 'call' && <div class="qr">{QUICK.map((e) => <button key={e} type="button" onClick={() => react(e, close)} aria-label={'React ' + e}>{e}</button>)}<button type="button" onClick={() => setMore(!more)} aria-label="More reactions"><I n="plus" s={20} /></button></div>}
        {more ? <EmojiPicker onPick={(e) => react(e, close)} /> : <>
          {!blocked && it('Reply', 'reply', () => reply(m))}
          {m.text && m.kind !== 'sticker' && it('Copy text', 'copy', () => copyText(plain(m.text), 'Copied'))}
          {it('Save message', 'star', () => api.star({ id: m.id, on: true }).then(() => toast('Saved. Find it under More, Kept for you'), err))}
          {it('Remind me', 'bell', () => remindMe(m))}
          {m.text && m.data?.fx !== 'ink' && m.kind !== 'sticker' && it('Show very big', 'expand', () => bigText(plain(m.text)))}
          {m.text && m.data?.fx !== 'ink' && m.kind !== 'sticker' && canSpeak() && it('Read aloud', 'speaker', () => speak(m.text))}
          {!['gift', 'drop', 'card'].includes(m.kind) && !m.data?.once && it('Forward', 'forward', () => open('forward', m))}
          {mine && ['text', 'image', 'video'].includes(m.kind) && Date.now() - m.at < (app.me.pro ? 7 : 1) * 864e5 && it('Edit', 'edit', () => edit(m))}
          {(c.kind === 'dm' || c.can.pin) && it(m.pinned ? 'Unpin' : 'Pin', 'tack', () => api.pinMessage({ id: m.id, on: !m.pinned }).catch(err))}
          {m.data?.media && !m.data.once && it('Save to this device', 'download', () => { const a = document.createElement('a'); a.href = '/media/' + m.data.media.id + '?download'; a.download = ''; a.click(); })}
          {mine && c.kind === 'group' && it('Seen by', 'eye', () => seenBy(m, c))}
          {!mine && it('Report', 'flag', () => open('report', { kind: 'message', id: m.id, what: 'message' }), true)}
          {it('Delete', 'trash', () => actionSheet([
            (mine || canMod) && { label: mine ? 'Unsend for everyone' : 'Delete for everyone', danger: true, onClick: () => api.deleteMessage({ id: m.id, forAll: true }).catch(err) },
            { label: 'Delete for me', danger: true, onClick: () => api.deleteMessage({ id: m.id }).catch(err) }], 'Delete message'), true)}
        </>}
        <button type="button" class="sheet-i cancel" onClick={() => close()}>Cancel</button>
      </div>
    );
  }, { label: 'Message options' });
}
function seenBy(m, c) { const o = c.members.filter((x) => x.id !== app.me.id), a = o.filter((x) => x.read >= m.id), b = o.filter((x) => x.read < m.id); openOverlay(({ close }) => <Dialog title="Seen by" close={close}>{[['Read', a], ['Not read yet, or receipts are off', b]].map(([l, xs]) => xs.length > 0 && <><h3 class="sect">{l}</h3>{xs.map((u) => <div class="urow" key={u.id}><Avatar user={u} size={38} /><b>{u.name}</b></div>)}</>)}</Dialog>, { label: 'Seen by' }); }
openers.forward = (m) => openOverlay(({ close }) => {
  const C = useLoad(async () => (await api.convs()).items), [sel, setSel] = useState([]), [q, setQ] = useState(''), [busy, setBusy] = useState(false);
  const t = q.trim().toLowerCase();
  return (
    <Dialog title="Forward to" close={close} footer={<button type="button" class="btn primary block" disabled={!sel.length || busy} onClick={async () => { setBusy(true); try { await api.forward({ id: m.id, to: sel }); close(); toast('Forwarded'); } catch (e) { err(e); setBusy(false); } }}>Send{sel.length > 0 && ' to ' + sel.length}</button>}>
      <div class="dlg-search"><I n="search" s={18} /><input type="search" placeholder="Search chats" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search chats" /></div>
      {!C.data ? <Spinner /> : C.data.filter((c) => !t || convName(c).toLowerCase().includes(t)).map((c) => <label class="urow pickc" key={c.id}><Avatar user={convFace(c)} size={42} /><b>{convName(c)}</b><input type="checkbox" checked={sel.includes(c.id)} disabled={sel.length >= 10 && !sel.includes(c.id)} onChange={() => setSel((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))} /></label>)}
    </Dialog>
  );
}, { label: 'Forward' });

// ---------- writing a message ----------
function Composer({ c, replyTo, clearReply, editing, clearEdit, jumpEnd }) {
  const key = 'bc.draft.' + c.id, [text, setText] = useState(() => { try { return localStorage.getItem(key) || ''; } catch { return ''; } });
  const [emo, setEmo] = useState(false), [rec, setRec] = useState(false), [busy, setBusy] = useState(false), [at, setAt] = useState(null);
  const ta = useRef(), file = useRef(), typed = useRef(0), wrap = useRef();
  useEffect(() => { if (editing) { setText(editing.text); ta.current?.focus(); } }, [editing]);
  useEffect(() => { if (replyTo) ta.current?.focus(); }, [replyTo]);
  useEffect(() => { if (!editing) try { text ? localStorage.setItem(key, text) : localStorage.removeItem(key); } catch {} }, [text]);
  useLayoutEffect(() => { const e = ta.current; if (e) { e.style.height = 'auto'; e.style.height = Math.min(e.scrollHeight, 150) + 'px'; } }, [text, rec]);
  useEffect(() => { if (!emo) return; const f = (e) => { if (!wrap.current.contains(e.target)) setEmo(false); }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f); }, [emo]);
  const put = (o) => { queue({ convId: c.id, replyTo: replyTo || undefined, ...o }); clearReply(); jumpEnd(); };
  const insert = (s, e = s) => { const el = ta.current, a = el.selectionStart ?? text.length, b = el.selectionEnd ?? a, sel = text.slice(a, b), wrapIt = s !== e || /^[*_~`]+$/.test(s); const mid = wrapIt ? s + sel + e : s; setText(text.slice(0, a) + mid + text.slice(b)); requestAnimationFrame(() => { el.focus(); const p = wrapIt && !sel ? a + s.length : a + mid.length; el.setSelectionRange(p, p); }); };
  async function submit(e) {
    e?.preventDefault(); const t = text.trim(); if (!t) return;
    if (!editing && t[0] === '/' && command(t)) return;
    if (editing) { try { await api.editMessage({ id: editing.id, text: t }); clearEdit(); setText(''); } catch (er) { err(er); } return; }
    setText(''); setEmo(false); typed.current = 0; put({ kind: 'text', text: t });
  }
  const members = at != null && c.kind === 'group' ? c.members.filter((m) => m.id !== app.me.id && (m.username.startsWith(at) || m.name.toLowerCase().startsWith(at))).slice(0, 6) : [];
  const mention = (u) => { const p = ta.current.selectionStart, s = text.slice(0, p).replace(/@[\w.]*$/, '@' + u.username + ' '); setText(s + text.slice(p)); setAt(null); ta.current.focus(); };
  const input = (e) => { const v = e.target.value; setText(v); const m = /(?:^|\s)@([\w.]*)$/.exec(v.slice(0, e.target.selectionStart)); setAt(m ? m[1].toLowerCase() : null); if (v && Date.now() - typed.current > 2500) { typed.current = Date.now(); wsSend({ t: 'typing', conv: c.id }); } };
  const keys = (e) => {
    if (e.key === 'Enter' && members.length && at && !members.some((u) => u.username === at)) { e.preventDefault(); return mention(members[0]); }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); submit(); }
    if (e.key === 'Escape') { if (emo) setEmo(false); else if (editing) { clearEdit(); setText(''); } else if (replyTo) clearReply(); }
    if (e.key === 'ArrowUp' && !text && !editing) { const l = c.last?.(); if (l) { e.preventDefault(); c.edit(l); } }
    if (e.ctrlKey || e.metaKey) { const k = { b: '*', i: '_', u: '__' }[e.key.toLowerCase()]; if (k) { e.preventDefault(); insert(k, k); } }
  };
  async function files(list) {
    const fs = [...list].slice(0, 10); if (!fs.length) return;
    setBusy(true); const one = once.current; once.current = false; if (one && fs.some((f) => !/^(image\/(?!svg|gif)|video\/(mp4|webm|quicktime))/.test(f.type))) { setBusy(false); return toast('Only photos and videos can be sent for one look.', 'error'); }
    const cap = app.me.caps?.file || 1e7, vcap = app.me.caps?.video || 1e7;
    for (const f of fs) try {
      // Too big for the server: it goes straight from this device to theirs.
      if (f.size > (/^video\//.test(f.type) ? vcap : /^image\/(?!svg|gif)/.test(f.type) ? 1e9 : cap) || (f.type === 'image/gif' && f.size > 15e6)) { await sendDrop(c, f, replyTo); clearReply(); jumpEnd(); continue; }
      if (f.type === 'image/gif') { const u = await createImageBitmap(f); put({ kind: 'image', blob: f, w: u.width, h: u.height }); }
      else if (/^image\/(?!svg)/.test(f.type)) { const r = await resizeImage(f, 1600, 0.84); put({ kind: 'image', blob: r.blob, w: r.w, h: r.h, once: one || undefined }); }
      else if (/^video\/(mp4|webm|quicktime)/.test(f.type)) { const v = await readVideo(f).catch(() => null); if (v) put({ kind: 'video', blob: f, w: v.w, h: v.h, dur: v.dur, poster: v.poster, once: one || undefined }); else if (one) throw new Error('This video cannot be sent for one look. Try another one.'); else put({ kind: 'file', blob: f, name: f.name }); }
      else put({ kind: 'file', blob: f, name: f.name });
    } catch (e) { err(e); }
    setBusy(false);
  }
  const card = (x) => put({ kind: 'card', card: x, text: x.q || '' }), draw = () => open('sketch', (f) => files([f]));
  function command(t) {
    const [, k, rest] = /^\/(\w+)\s*([\s\S]*)$/.exec(t) || []; if (!Object.hasOwn(COMMANDS, k || '')) return false; setText('');
    if (['poll', 'list', 'event'].includes(k)) newCardSheet(k, card); else if (k === 'dice') card({ type: 'dice', n: 2, s: 6 }); else if (['coin', 'xo', 'four'].includes(k)) card({ type: k }); else if (k === 'pick') { const o = rest.split(/,| or /).map((x) => x.trim()).filter(Boolean); if (o.length > 1) card({ type: 'pick', opts: o }); else newCardSheet('pick', card); } else if (k === 'draw') draw(); else if (k === 'later') { if (rest) sendLater(c.id, rest); else toast('Write the message after /later', 'error'); } else if (k === 'note') api.selfChat().then((r) => (rest ? api.send({ convId: r.id, text: rest }).then(() => toast('Written in My notes')) : go('#/messages/' + r.id))).catch(err); else put({ kind: 'text', text: (rest ? rest + ' ' : '') + COMMANDS[k] });
    return true;
  }
  const how = () => { const t = text.trim(); if (!t) return; openOverlay(({ close }) => <Dialog title="How to send it" close={close}><button type="button" class="sheet-i" onClick={() => { close(); sendLater(c.id, t, () => { setText(''); try { localStorage.removeItem(key); } catch {} }); }}><I n="clock" s={20} /><span>Send later</span></button><div class="lbl">With an effect</div><div class="togs fxs">{Object.entries(EFFECTS).map(([k, [l, e]]) => <button key={k} type="button" class="tog" onClick={() => { close(); setText(''); put({ kind: 'text', text: t, fx: k }); bus.emit('mfx', k); }}><span>{e}</span><b>{l}</b></button>)}</div></Dialog>, { label: 'How to send it' }); };
  const once = useRef(false), oneLook = () => { once.current = true; pick('image/*,video/*'); };
  const camera = () => open('camera', { done: async (s) => { if (s.file) return files([s.file]); if (s.kind === 'image') { const r = await resizeImage(s.blob, 1600, 0.86); put({ kind: 'image', blob: r.blob, w: r.w, h: r.h }); } else put({ kind: 'video', blob: s.blob, w: s.w, h: s.h, dur: s.dur, poster: s.poster }); } });
  const pick = (accept) => { file.current.accept = accept; file.current.click(); }, gift = () => open('gifts', { dm: c.kind === 'dm', send: (g) => api.send({ convId: c.id, ...g }).then((m) => { bus.emit('sent', m); jumpEnd(); bus.emit('gift', { k: g.gift, name: 'You' }); }, err) });
  const place = () => { if (!navigator.geolocation || !window.isSecureContext) return toast(mediaProblem(null, 'location'), 'error'); toast('Finding your location'); navigator.geolocation.getCurrentPosition(async (p) => { if (await confirmBox({ title: 'Share your location?', text: 'Everyone in this chat will see where you are now. It does not update.', ok: 'Share' })) put({ kind: 'location', lat: p.coords.latitude, lng: p.coords.longitude }); }, () => toast('Your location is not available. Allow location for this site and try again.', 'error'), { timeout: 15000 }); };
  const attach = () => actionSheet([
    { label: 'Photo or video', icon: 'image', onClick: () => pick('image/*,video/*') },
    { label: 'Camera', icon: 'camera', onClick: camera },
    { label: 'File of any size', icon: 'file', onClick: () => pick('') },
    c.kind === 'dm' && { label: 'Photo or video for one look', icon: 'eye', onClick: oneLook },
    { label: 'Poll, list, event or game', icon: 'chart', onClick: () => open('together', { send: card }) },
    { label: 'Drawing', icon: 'edit', onClick: draw },
    { label: 'Quick answers', icon: 'bolt', onClick: () => open('quick', (t) => { setText(t); ta.current?.focus(); }) },
    { label: 'Gift', icon: 'gift', onClick: gift },
    { label: 'Location', icon: 'pin', onClick: place }], 'Send');
  const calc = editing ? null : sum(text);
  if (rec) return <div class="t-form"><Recorder onClose={() => setRec(false)} onSend={(v) => put({ kind: 'voice', blob: v.blob, dur: v.dur, peaks: v.peaks })} /></div>;
  return (
    <div class="t-comp" ref={wrap}>
      {emo && <div class="emo-pop"><EmojiPicker onPick={(e) => insert(e)} onSticker={editing ? undefined : (e) => { setEmo(false); put({ kind: 'sticker', text: e }); }} />
        <div class="fmt">{[['*', 'Bold', <b>B</b>], ['_', 'Italic', <i>I</i>], ['__', 'Underline', <u>U</u>], ['~', 'Strikethrough', <s>S</s>], ['`', 'Monospace', <code>M</code>]].map(([k, l, x]) => <button key={k} type="button" aria-label={l} title={l} onClick={() => insert(k, k)}>{x}</button>)}</div></div>}
      {members.length > 0 && <div class="ats" role="listbox">{members.map((u) => <button key={u.id} type="button" role="option" class="urow-main pick" onClick={() => mention(u)}><Avatar user={u} size={30} /><b>{u.username}</b><span class="muted">{u.name}</span></button>)}</div>}
      {!editing && /^\/\w*$/.test(text) && <div class="ats cmds" role="listbox">{Object.entries(COMMANDS).filter(([k]) => k.startsWith(text.slice(1))).map(([k, l]) => <button key={k} type="button" role="option" class="urow-main pick" onClick={() => { if (['later', 'pick', 'note'].includes(k)) { setText('/' + k + ' '); ta.current?.focus(); } else command('/' + k); }}><b>/{k}</b><span class="muted">{l}</span></button>)}</div>}
      {calc && <button type="button" class="calc" onClick={() => { setText(text + ' ' + calc); ta.current?.focus(); }}>= <b>{calc}</b></button>}
      {(replyTo || editing) && <div class="t-quote"><I n={editing ? 'edit' : 'reply'} s={16} /><span><b>{editing ? 'Edit message' : 'Reply to ' + (replyTo.from.id === app.me.id ? 'yourself' : replyTo.from.name)}</b>{plain((editing || replyTo).text) || 'Message'}</span><button type="button" class="ibtn sm" aria-label="Cancel" onClick={() => { if (editing) { clearEdit(); setText(''); } else clearReply(); }}><I n="x" s={16} /></button></div>}
      <form class="t-form" onSubmit={submit}>
        <button type="button" class="ibtn" onClick={() => setEmo(!emo)} aria-expanded={emo} aria-label="Emoji and text style"><I n="smile" /></button>
        <textarea ref={ta} class="t-input" rows={1} placeholder="Type a message..." maxLength={4000} value={text} onInput={input} onKeyDown={keys} onPaste={(e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); files(f); } }} aria-label="Message" />
        <input ref={file} type="file" multiple hidden onChange={(e) => { files(e.target.files); e.target.value = ''; }} />
        {!editing && <button type="button" class="ibtn" disabled={busy} onClick={attach} aria-label="Attach"><I n="clip" s={21} /></button>}
        {!editing && !text && <><button type="button" class="ibtn wide-o" disabled={busy} onClick={() => pick('image/*,video/*')} aria-label="Photo or video"><I n="image" s={21} /></button><button type="button" class="ibtn" onClick={camera} aria-label="Camera"><I n="camera" s={21} /></button><button type="button" class="ibtn wide-o" onClick={gift} aria-label="Send a gift"><I n="gift" s={21} /></button></>}
        {text.trim() && !editing && <button type="button" class="ibtn" onClick={how} aria-label="Effects and send later"><I n="clock" s={20} /></button>}
        {text.trim() ? <button type="submit" class="ibtn send" aria-label={editing ? 'Save' : 'Send'}><I n={editing ? 'check' : 'send'} s={20} /></button> : <button type="button" class="ibtn send" onClick={() => setRec(true)} aria-label="Record a voice note"><I n="mic" /></button>}
      </form>
    </div>
  );
}

// ---------- one conversation ----------
const asTemp = (x) => ({ id: x.clientId, clientId: x.clientId, convId: x.convId, from: app.me, kind: x.kind, text: x.text || '', at: x.at, temp: true, failed: x.state === 'failed' && x.error, reactions: [], edited: 0,
  url: x.url || (x.blob && (x.url = URL.createObjectURL(x.kind === 'video' ? x.poster : x.blob))), progress: x.progress, reply: x.replyTo && { id: x.replyTo.id, from: x.replyTo.from.username, text: x.replyTo.text, kind: x.replyTo.kind }, data: { media: x.blob ? { w: x.w, h: x.h, dur: x.dur } : undefined, fx: x.fx, once: x.once, dur: x.dur, peaks: x.peaks, name: x.name, size: x.blob?.size, lat: x.lat, lng: x.lng } });
function seenLine(c, online) { const o = c.members.find((m) => m.id !== app.me.id); if (!o || !online) return ''; return o.online ? 'Online' : o.seen ? 'Last seen ' + (Date.now() - o.seen < 6e4 ? 'just now' : dayLabel(o.seen) === 'Today' ? 'today at ' + clock(o.seen) : timeAgo(o.seen) + (/^\d/.test(timeAgo(o.seen)) ? ' ago' : '')) : ''; }

function Thread({ id }) {
  const [c, setC] = useState(null), [msgs, setMsgs] = useState([]), [next, setNext] = useState(null), [newer, setNewer] = useState(false), [fail, setFail] = useState(null), [ready, setReady] = useState(false);
  const [replyTo, setReply] = useState(null), [editing, setEdit] = useState(null), [typ, setTyp] = useState({}), [, tick] = useState(0), [find, setFind] = useState(false), [hot, setHot] = useState(0), [away, setAway] = useState(false);
  const sc = useRef(), stick = useRef(true), keep = useRef(null), ref = useRef({}); ref.current = { msgs, c, newer };
  const save = (m, conv) => { if (conv) kv.set('conv:' + id, conv); if (m) kv.set('msgs:' + id, m.slice(-60)); };
  const merge = (list) => setMsgs((old) => { const by = new Map(old.map((m) => [m.id, m])); for (const m of list) by.set(m.id, m); const r = [...by.values()].sort((a, b) => a.id - b.id); save(r); return r; });
  const read = () => { const m = ref.current.msgs.at(-1); if (m && document.visibilityState === 'visible' && !ref.current.newer && app.online) api.markRead({ convId: id, id: m.id }).catch(() => {}); };
  const loadConv = () => api.conv({ id }).then((x) => { setC(x); save(null, x); return x; });
  async function latest() { const r = await api.messages({ convId: id }); stick.current = true; setMsgs(r.items); setNext(r.next); setNewer(false); save(r.items); }
  useEffect(() => {
    let on = true;
    (async () => {
      await outbox();
      const [cc, cm] = await Promise.all([kv.get('conv:' + id), kv.get('msgs:' + id)]);
      if (on && cc && cm) { setC(cc); setMsgs(cm); setReady(true); }
      try { await loadConv(); await latest(); if (on) setReady(true); } catch (e) { if (on && !(e.code === 'network' && cc)) setFail(e); }
    })();
    return () => { on = false; };
  }, [id]);
  useEffect(read, [msgs.length, newer]);
  useEffect(() => { if (ready && app.jumpTo) { const j = app.jumpTo; app.jumpTo = null; jump(j); } }, [ready]);
  useEffect(() => { const f = () => read(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  useBus('outbox', () => tick((n) => n + 1)); useBus('online', () => tick((n) => n + 1));
  useBus('sent', (m) => m.convId === id && !ref.current.newer && merge([m]));
  useBus('cleared', (x) => { if (x === id) { setMsgs([]); setNext(null); loadConv(); } });
  useBus('hello', async () => { // fill the gap after being offline
    try { await loadConv(); const l = ref.current.msgs.at(-1); if (!l) return latest(); if (ref.current.newer) return; const r = await api.messages({ convId: id, after: l.id }); if (r.more) return latest(); merge(r.items); const f = ref.current.msgs[0]; if (f) { const h2 = await api.messages({ convId: id }); merge(h2.items); } } catch (e) { if (e.code === 'not_found') setFail(e); }
  });
  useBus('evt', async (e) => {
    if (e.conv !== id && e.t !== 'presence' && e.t !== 'call') return;
    if (e.t === 'msg') { if (e.msg.data?.fx && e.msg.from.id !== app.me.id && document.visibilityState === 'visible') bus.emit('mfx', e.msg.data.fx); if (e.msg.kind === 'gift' && e.msg.from.id !== app.me.id) bus.emit('gift', { k: e.msg.data.gift, name: e.msg.from.name }); setTyp((t) => ({ ...t, [e.msg.from.id]: 0 })); if (!ref.current.newer) merge([e.msg.fetch ? await api.message({ id: e.msg.id }).catch(() => e.msg) : e.msg]); }
    else if (e.t === 'msgup') setMsgs((o) => { const r = o.map((m) => (m.id === e.msg.id ? { ...e.msg, post: m.post, story: m.story } : m)); save(r); return r; });
    else if (e.t === 'msghide') setMsgs((o) => { const r = o.filter((m) => m.id !== e.id); save(r); return r; });
    else if (e.t === 'conv') { loadConv().then(() => e.reload && latest()).catch((er) => { if (er.code === 'not_found') { toast('You are no longer in this group.'); go('#/messages'); } }); }
    else if (e.t === 'read' || e.t === 'dlv') setC((x) => x && { ...x, members: x.members.map((m) => (m.id === e.uid ? { ...m, delivered: Math.max(m.delivered, e.id), ...(e.t === 'read' ? { read: Math.max(m.read, e.id) } : {}) } : m)) });
    else if (e.t === 'typing') { setTyp((t) => ({ ...t, [e.uid]: Date.now() })); setTimeout(() => tick((n) => n + 1), 4100); }
    else if (e.t === 'presence') setC((x) => x && { ...x, members: x.members.map((m) => (m.id === e.id && m.online !== undefined ? { ...m, online: e.online, seen: e.seen } : m)) });
    else if (e.t === 'call' && e.call.convId === id) setC((x) => x && { ...x, call: e.call.endedAt ? null : { id: e.call.id, kind: e.call.kind } });
  });
  const pend = pendingFor(id).filter((x) => !msgs.some((m) => m.clientId === x.clientId)).map(asTemp);
  useLayoutEffect(() => {
    const el = sc.current; if (!el) return;
    if (keep.current != null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null; } else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, pend.length, ready, typ]);
  useEffect(() => { const el = sc.current; if (!el || !window.ResizeObserver) return; const o = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight; }); o.observe(el); if (el.firstElementChild) o.observe(el.firstElementChild); return () => o.disconnect(); }, [ready]);
  const older = useRef(false);
  const onScroll = async () => {
    const el = sc.current; if (!el) return; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; setAway(!stick.current);
    if (el.scrollTop < 200 && next && !older.current) { older.current = true; try { const r = await api.messages({ convId: id, before: next }); if (!sc.current) return; keep.current = el.scrollHeight - el.scrollTop; setMsgs((o) => [...r.items, ...o]); setNext(r.next); } catch (e) { err(e); } finally { older.current = false; } }
  };
  const jump = async (mid) => {
    if (!ref.current.msgs.some((m) => m.id === mid)) try { const r = await api.messages({ convId: id, around: mid }); if (!r.items.some((m) => m.id === mid)) return toast('That message is no longer here.'); stick.current = false; setMsgs(r.items); setNext(r.next); setNewer(!!r.newer); } catch (e) { return err(e); }
    setTimeout(() => { document.getElementById('m' + mid)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); setHot(mid); setTimeout(() => setHot(0), 1800); }, 60);
  };
  if (fail) return <div class="m-empty"><ErrorBox error={fail} /><a class="btn ghost" href="#/messages">Back to messages</a></div>;
  if (!c || !ready) return <Spinner />;
  const group = c.kind === 'group', others = c.members.filter((m) => m.id !== app.me.id), typing = Object.entries(typ).filter(([, t]) => Date.now() - t < 4000).map(([u]) => c.members.find((m) => m.id === u)).filter(Boolean);
  const got = others.length ? Math.min(...others.map((m) => m.delivered)) : 0, seen = others.length ? Math.min(...others.map((m) => m.read)) : 0;
  const all = [...msgs, ...pend], look = c.look || {}, mayCall = group ? c.can.call : !c.blocked;
  const status = !app.online ? 'Waiting for connection' : typing.length ? (group ? typing.map((t) => t.name.split(' ')[0]).join(', ') + ' typing' : 'typing') : group ? c.members.length + ' members' + (others.some((m) => m.online) ? ', ' + (others.filter((m) => m.online).length + 1) + ' online' : '') : seenLine(c, app.online);
  let day = '';
  return (
    <section class={cx('m-thread', wallOf(look.wall || pref('wall', 'w10'), app.me.pro), look.shape && 'sh-' + look.shape)} style={look.accent ? { '--bub': look.accent } : undefined}>
      <Wall id={id} /><span class="wmark" aria-hidden="true"><Mark size={300} flat /></span>
      <header class="t-head">
        <a class="ibtn back" href="#/messages" aria-label="Back to messages"><I n="left" /></a>
        {group ? <button type="button" class="av-btn" onClick={() => open('groupInfo', c)} aria-label="Group details"><Avatar user={convFace(c)} size={56} /></button> : <StoryAvatar user={c.user} size={56} ring={c.user.ring} />}
        <button type="button" class="t-who" onClick={() => (group ? open('groupInfo', c) : c.user.id && go('#/u/' + c.user.username))}><b><span class={nm(c.user)}>{convName(c)}</span>{c.user?.verified && <Verified k={c.user?.verified} />}<ProTag u={c.user} s={15} /><Mood u={c.user} />{c.timer > 0 && <I n="clock" s={15} class="tmr" />}</b><span class={cx('muted small', typing.length && 'typing', status === 'Online' && 'live')} aria-live="polite">{status}</span></button>
        {mayCall && <><button type="button" class="ibtn" onClick={() => open('callConv', { conv: c, kind: 'audio' })} aria-label="Voice call"><I n="phone" s={20} /></button><button type="button" class="ibtn" onClick={() => open('callConv', { conv: c, kind: 'video' })} aria-label="Video call"><I n="video" /></button></>}
        <button type="button" class="ibtn wide-o" onClick={() => setFind(true)} aria-label="Search in this chat"><I n="search" s={20} /></button>
        <button type="button" class="ibtn" aria-label="Chat options" onClick={() => actionSheet([
          { label: group ? 'Group details' : 'View profile', icon: group ? 'users' : 'user', onClick: () => (group ? open('groupInfo', c) : go('#/u/' + c.user.username)) },
          { label: 'Search in chat', icon: 'search', onClick: () => setFind(true) },
          { label: 'Photos, videos and files', icon: 'images', onClick: () => open('shared', c) },
          { label: 'Wallpaper and colours', icon: 'palette', onClick: () => open('chatLook', c) },
          (!group || c.can.info) && { label: 'Disappearing messages' + (c.timer ? ', on' : ''), icon: 'clock', onClick: () => actionSheet([[0, 'Off'], [60, 'After 1 minute'], [3600, 'After 1 hour'], [86400, 'After 1 day'], [604800, 'After 1 week'], [2592000, 'After 30 days']].map(([s, l]) => ({ label: l, icon: c.timer === s ? 'check' : undefined, onClick: () => api.setTimer({ id, seconds: s }).catch(err) })), 'New messages disappear for everyone') },
          { label: 'Go to a date', icon: 'search', onClick: () => goDate(c, jump) },
          { label: 'This chat in numbers', icon: 'chart', onClick: () => open('chatStats', c) },
          { label: 'Save the chat as a text file', icon: 'download', onClick: () => exportChat(c, convName(c)) },
          { label: 'Mute, pin, archive or delete', icon: 'sliders', onClick: () => convMenu(c) }], convName(c))}><I n="more" /></button>
      </header>
      {c.call && <button type="button" class="t-call" onClick={async () => { const k = (await api.activeCalls()).items.find((x) => x.id === c.call.id); open('joinCall', k || { id: c.call.id, kind: c.call.kind, convKind: c.kind, title: c.title, parties: [] }); }}><I n={c.call.kind === 'video' ? 'video' : 'phone'} s={16} /> A call is in progress. Tap to join.</button>}
      {find && <Find id={id} close={() => setFind(false)} jump={jump} />}
      {c.pins.length > 0 && !find && <button type="button" class="t-pin" onClick={() => (c.pins.length > 1 ? actionSheet(c.pins.map((p) => ({ label: p.from.name + ': ' + (plain(p.text) || p.kind).slice(0, 60), icon: 'tack', onClick: () => jump(p.id) })), 'Pinned messages') : jump(c.pins[0].id))}><I n="tack" s={16} /><span><b>{c.pins.length > 1 ? c.pins.length + ' pinned messages' : 'Pinned'}</b>{plain(c.pins[0].text) || c.pins[0].kind}</span></button>}
      <div class="t-scroll" ref={sc} onScroll={onScroll}><div class="t-in">
        {!next && <div class="t-intro"><Avatar user={convFace(c)} size={84} /><b>{convName(c)}</b><span class="muted">{group ? c.about || c.members.length + ' members' : '@' + c.user.username}</span></div>}
        {next && <Spinner />}
        {all.map((m, i) => {
          const d = dayLabel(m.at), p = all[i - 1], n = all[i + 1], same = (a, b) => a && b && a.from.id === b.from.id && Math.abs(a.at - b.at) < 3e5 && !['system', 'call'].includes(a.kind) && !['system', 'call'].includes(b.kind) && dayLabel(a.at) === dayLabel(b.at);
          const head = d !== day && <div class="t-day" key={'d' + d + m.id}><span>{(day = d)}</span></div>;
          if (m.kind === 'system') return <>{head}<p class="t-sys" key={m.id}>{sysLine(m.data)}</p></>;
          if (m.kind === 'call' && !m.deleted) { const l = callLine(m); return <>{head}<div class={cx('t-callrow', l.miss && 'miss')} key={m.id}><I n={m.data.kind === 'video' ? 'video' : 'phone'} s={16} />{l.t}<time>{clock(m.at)}</time>{mayCall && !c.call && <button type="button" class="lnk-btn" onClick={() => open('callConv', { conv: c, kind: m.data.kind })}>Call again</button>}</div></>; }
          return <>{head}<Bubble key={m.clientId || m.id} m={m} c={c} first={!same(p, m)} last={!same(m, n)} hot={hot === m.id} jump={jump} reply={(r) => { setEdit(null); setReply(r); }} tick={<Tick s={m.temp ? 'wait' : m.id <= seen ? 'read' : m.id <= got ? 'got' : 'sent'} />} act={(x) => messageMenu(x, c, { reply: (r) => { setEdit(null); setReply(r); }, edit: (r) => { setReply(null); setEdit(r); } })} /></>;
        })}
        {typing.length > 0 && <TypingPill users={typing} />}
      </div></div>
      {(away || newer) && <button type="button" class="t-down" onClick={() => { stick.current = true; if (newer) latest().catch(err); else sc.current.scrollTo({ top: sc.current.scrollHeight, behavior: 'smooth' }); }} aria-label="Go to the newest message"><I n="down" s={20} /></button>}
      {group && !c.can.send ? <p class="t-blocked muted">Only admins can send messages in this group.</p> : !group && c.blocked ? <p class="t-blocked muted">{c.iBlocked ? <>You blocked this account. <button type="button" class="lnk-btn" onClick={() => api.unblock({ userId: c.user.id }).then(loadConv, err)}>Unblock</button></> : 'You cannot message this account.'}</p>
        : <Composer key={id} c={{ ...c, last: () => msgs.findLast((m) => m.from.id === app.me.id && m.kind === 'text' && !m.deleted && Date.now() - m.at < (app.me.pro ? 7 : 1) * 864e5), edit: setEdit }} replyTo={replyTo} clearReply={() => setReply(null)} editing={editing} clearEdit={() => setEdit(null)} jumpEnd={() => { stick.current = true; }} />}
    </section>
  );
}
function goDate(c, jump) { openOverlay(({ close }) => <Dialog title="Go to a date" close={close}><form class="form" onSubmit={async (e) => { e.preventDefault(); const t = new Date(e.target.elements.d.value + 'T00:00').getTime(); try { const r = await api.messageOn({ convId: c.id, at: t }); close(); if (r.id) jump(r.id); else toast('No messages on or after that day.'); } catch (x) { err(x); } }}><label class="lbl" for="gd">Day</label><input id="gd" name="d" class="fld" type="date" required max={new Date().toISOString().slice(0, 10)} /><button type="submit" class="btn primary">Go</button></form></Dialog>, { label: 'Go to a date' }); }
function sysLine(d) { const me = app.me.username, n = (u) => (u === me ? 'you' : u), By = d.by === me ? 'You' : d.by, w = (d.who || []).map(n).join(', '); return { create: By + ' created the group', timer: d.s ? `${By} turned on disappearing messages: ${{ 60: '1 minute', 3600: '1 hour', 86400: '1 day', 604800: '1 week', 2592000: '30 days' }[d.s] || d.s + ' seconds'}` : By + ' turned off disappearing messages', add: `${By} added ${w}`, remove: `${By} removed ${w}`, leave: By + ' left', join: By + ' joined with the invite link', title: `${By} named the group \u201c${d.title}\u201d`, info: By + ' updated the group details', photo: By + ' changed the group photo', perms: By + ' changed the group permissions', role: `${By} made ${w} ${{ member: 'a regular member', moderator: 'a moderator', admin: 'an admin', owner: 'the owner' }[d.role]}` }[d.act] || ''; }
function Find({ id, close, jump }) {
  const [q, setQ] = useState(''), dq = useDebounced(q.trim(), 250), R = useLoad(() => (dq.length > 1 ? api.searchMessages({ convId: id, q: dq }).then((r) => r.items) : Promise.resolve(null)), [dq]);
  return (
    <div class="t-find"><div class="dlg-search"><I n="search" s={18} /><input type="search" placeholder="Search in this chat" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search in this chat" ref={(e) => e && !e.dataset.f && ((e.dataset.f = 1), e.focus())} /><button type="button" class="ibtn sm" onClick={close} aria-label="Close search"><I n="x" s={16} /></button></div>
      {R.data && <div class="t-hits">{R.data.map((m) => <button type="button" key={m.id} onClick={() => jump(m.id)}><b>{m.from.name}</b><time>{timeAgo(m.at)}</time><span>{plain(m.text).slice(0, 120)}</span></button>)}{!R.data.length && <p class="muted pad">No messages with those words.</p>}</div>}</div>
  );
}

// A photo of your own behind one chat. It stays on this device.
function Wall({ id }) { const [u, setU] = useState(''); const load = () => kv.get('wall:' + id).then((b) => setU((o) => { if (o) URL.revokeObjectURL(o); return b ? URL.createObjectURL(b) : ''; })); useEffect(() => { load(); }, []); useBus('wall', load); return u ? <img class="wall-p" src={u} alt="" /> : null; }
export function MessagesPage({ id, only }) {
  const [list, setList] = useState(null), [error, setError] = useState(null), N = useLoad(() => api.notes(), []), t = useRef(0);
  const load = () => api.convs().then((r) => { setList(r.items); setError(null); kv.set('convs', r.items); }, setError);
  const soon = () => { clearTimeout(t.current); t.current = setTimeout(load, 120); };
  useEffect(() => { kv.get('convs').then((x) => x && setList((o) => o || x)); load(); }, []);
  useBus('evt', (e) => ['msg', 'msgup', 'conv', 'badges', 'msghide'].includes(e.t) && soon()); useBus('sent', soon); useBus('hello', () => { soon(); N.reload(); }); useBus('note', N.reload);
  useBus('evt', (e) => e.t === 'presence' && setList((l) => l && l.map((c) => (c.user?.id === e.id ? { ...c, user: { ...c.user, online: e.online } } : c))));
  return (
    <div class={cx('msgs', id && 'has-thread')}>
      <ConvList C={{ data: list, error, reload: load }} N={N} active={id} start={only} />
      {id ? <Thread key={id} id={id} /> : <section class="m-thread"><div class="m-empty"><I n="chat" s={54} /><h3>Your messages</h3><p class="muted">Choose a chat, or start a new one.</p><button type="button" class="btn primary" onClick={() => openers.newMessage()}>Send a message</button></div></section>}
    </div>
  );
}
// Runs all the time: confirms delivery and plays the message sound.
let dl = 0;
bus.on('evt', (e) => {
  if (e.t !== 'msg' || !app.me || e.msg.from.id === app.me.id) return;
  clearTimeout(dl); dl = setTimeout(() => api.delivered().catch(() => {}), 150);
  if (['system', 'call'].includes(e.msg.kind)) return;
  kv.get('convs').then((cs) => { if (!cs?.find((c) => c.id === e.conv)?.muted && !(document.visibilityState === 'visible' && location.hash === '#/messages/' + e.conv)) (TONES[app.me?.prefs?.sound] || TONES.chime)(); });
});
bus.on('hello', () => api.delivered().catch(() => {}));
