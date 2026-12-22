// The story strip above the chats, and the Stories page.
import { useRef, useState, useEffect } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, bus, useBus, useLoad, open } from '../state.js';
import { cx, Avatar, Img, PageHead, Skeleton, Empty } from './common.jsx';
import { StoryArt, textStyle } from './storyart.jsx';
import { timeAgo, plural } from '../lib/format.js';
function useTray() { const T = useLoad(() => api.storiesTray(), []); for (const e of ['seen', 'story-posted', 'tray-refresh', 'rel']) useBus(e, () => T.reload()); useEffect(() => { const t = setInterval(() => document.visibilityState === 'visible' && T.reload(), 60000); return () => clearInterval(t); }, []); return T; }
export function StoriesBar() {
  const T = useTray(), N = useLoad(() => api.notes(), []), tr = useRef(), [live, setLive] = useState({}), items = T.data?.items || [], mine = items.find((x) => x.user.id === app.me.id), others = items.filter((x) => x !== mine);
  useBus('note', N.reload); useBus('hello', N.reload);
  useBus('evt', (e) => e.t === 'presence' && setLive((l) => ({ ...l, [e.id]: e.online })));
  const by = (d) => tr.current.scrollBy({ left: d * 420, behavior: 'smooth' }), notes = N.data?.items || [], note = (id) => notes.find((x) => x.user.id === id), myNote = note(app.me.id), told = notes.filter((x) => x !== myNote && !others.some((o) => o.user.id === x.user.id));
  const Item = ({ u, on, ring, n, label, live: l, word, say }) => <div class="sb-i">{word && <button type="button" class={cx('sb-n', word.style?.bg, !word.at && 'ask')} style={textStyle(word.style)} onClick={say}>{word.text}</button>}<button type="button" class="sb-f" onClick={on} aria-label={label}><span class="pos"><Avatar user={u} size={84} ring={ring} n={n} />{l && <i class="on-dot" />}</span><b>{u.id === app.me.id ? 'Your Story' : u.name}</b></button></div>;
  return <section class="sb" aria-label="Stories"><h2><span><I n="play" s={14} fill /></span>Stories</h2><div class="sb-r"><button type="button" class="ibtn sb-a" onClick={() => by(-1)} aria-label="Earlier stories"><I n="left" /></button>
    <div class="sb-t" ref={tr}><div class="sb-i"><button type="button" class="sb-f" onClick={() => open('storyComposer')}><span class="sb-p"><I n="plus" s={30} sw={1.6} /></span><b>Add Story</b></button></div>
      <Item u={app.me} ring={mine ? 1 : 0} n={mine?.count} word={myNote || { text: 'Share a note' }} say={() => open('noteDialog', myNote)} on={() => (mine ? open('stories', { userId: app.me.id }) : open('storyComposer'))} label={mine ? 'View your story' : 'Add to your story'} />{others.map((x) => <Item key={x.user.id} u={x.user} ring={x.unseen ? 1 : 2} n={x.count} live={live[x.user.id]} word={note(x.user.id)} say={() => open('replyNote', note(x.user.id))} on={() => open('stories', { userId: x.user.id })} label={'View the story of ' + x.user.username + (x.unseen ? ', new' : '')} />)}
      {told.map((x) => <Item key={'n' + x.user.id} u={x.user} live={live[x.user.id]} word={x} say={() => open('replyNote', x)} on={() => open('replyNote', x)} label={'Reply to the note of ' + x.user.username} />)}
      {T.data && !others.length && !told.length && <p class="muted sb-e">Stories from people you follow show up here.</p>}</div>
    <button type="button" class="ibtn sb-a" onClick={() => by(1)} aria-label="More stories"><I n="right" /></button></div></section>;
}
function Card({ x }) {
  const S = useLoad(() => api.storiesOf({ userId: x.user.id }), [x.user.id, x.at]), st = S.data?.items.at(-1);
  return <button type="button" class={cx('st-c', x.unseen && 'new')} onClick={() => open('stories', { userId: x.user.id })} aria-label={'View the story of ' + x.user.name}>{st ? (st.media ? <Img id={st.media.poster || st.media.id} alt="" class={'f-' + (st.media.filter || 'none')} /> : <StoryArt st={st} still />) : <span class="img-ph" />}<span class="st-u"><Avatar user={x.user} size={40} ring={x.unseen ? 1 : 2} /><span><b>{x.user.id === app.me.id ? 'Your story' : x.user.name}</b><small>{plural(x.count, 'story', 'stories')}, {timeAgo(x.at)}</small></span></span></button>;
}
export function StoriesPage() {
  const T = useTray(), items = T.data?.items || [];
  return <div class="st-page"><PageHead title="Stories" right={<button type="button" class="btn primary" onClick={() => open('storyComposer')}><I n="plus" s={18} /> New story</button>} />{!T.data ? <Skeleton n={6} kind="card" /> : items.length ? <div class="st-g">{items.map((x) => <Card key={x.user.id} x={x} />)}</div> : <Empty icon="images" title="No stories yet" text="Share a photo, a video or some words. A story stays for 24 hours."><button type="button" class="btn primary" onClick={() => open('storyComposer')}>Add your story</button></Empty>}</div>;
}
export { bus };
