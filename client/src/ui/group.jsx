import { useState, useEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, uploadImage, kv } from '../api.js';
import { app, bus, useBus, useLoad, useInfinite, openOverlay, openers, open, toast, go } from '../state.js';
import { cx, Img, Avatar, Verified, Spinner, Sentinel, Empty, ErrorBox, useDebounced, copyText } from './common.jsx';
import { Dialog, actionSheet, confirmBox } from './overlays.jsx';
import { cropSquare, resizeImage } from '../lib/image.js';

const err = (e) => toast(e.message, 'error');
export function PeoplePicker({ sel, setSel, skip = [] }) {
  const [q, setQ] = useState(''), dq = useDebounced(q.trim(), 250);
  const R = useLoad(async () => (dq ? (await api.search({ q: dq })).users : (await api.following({ userId: app.me.id })).items), [dq]);
  const toggle = (u) => setSel((s) => (s.some((x) => x.id === u.id) ? s.filter((x) => x.id !== u.id) : [...s, u]));
  return (<>
    {sel.length > 0 && <div class="chips">{sel.map((u) => <button key={u.id} type="button" class="chip btn-chip" onClick={() => toggle(u)} aria-label={'Remove ' + u.username}>{u.username} ×</button>)}</div>}
    <div class="dlg-search"><I n="search" s={18} /><input type="search" placeholder="Search people" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
    {!R.data ? <Spinner /> : R.data.filter((u) => !skip.includes(u.id)).map((u) => <label class="urow pickc" key={u.id}><Avatar user={u} size={42} /><span class="urow-t"><b class="uname">{u.username}{u.verified && <Verified k={u.verified} />}</b><span class="muted">{u.name}</span></span><input type="checkbox" checked={sel.some((x) => x.id === u.id)} onChange={() => toggle(u)} /></label>)}
    {R.data && !R.data.length && <p class="muted pad">{dq ? 'No one found.' : 'Search for people by name or username.'}</p>}
  </>);
}
function PhotoPick({ photo, name, set }) {
  const f = useRef(), [busy, setBusy] = useState(false);
  return <div class="set-av"><Avatar user={{ name: name || 'G', username: name || 'group', avatar: photo }} size={72} /><input ref={f} type="file" accept="image/*" hidden onChange={async (e) => { const x = e.target.files[0]; e.target.value = ''; if (!x) return; setBusy(true); try { const r = await cropSquare(x, 400); await set((await uploadImage(r.blob, r.w, r.h)).id); } catch (er) { err(er); } setBusy(false); }} /><button type="button" class="btn ghost sm" disabled={busy} onClick={() => f.current.click()}>{busy ? 'Uploading' : photo ? 'Change photo' : 'Add a photo'}</button></div>;
}
openers.newGroup = () => openOverlay(({ close }) => {
  const [title, setTitle] = useState(''), [about, setAbout] = useState(''), [photo, setPhoto] = useState(null), [sel, setSel] = useState([]), [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); try { const r = await api.createGroup({ title, about, photo, members: sel.map((u) => u.id) }); close(); go('#/messages/' + r.id); if (r.skipped) toast(r.skipped + (r.skipped === 1 ? ' person only joins' : ' people only join') + ' groups made by people they follow. Send them the invite link.'); } catch (e) { err(e); setBusy(false); } };
  return (
    <Dialog title="New group" close={close} footer={<button type="button" class="btn primary block" disabled={!title.trim() || busy} onClick={make}>Create group</button>}>
      <PhotoPick photo={photo} name={title} set={(id) => setPhoto(id)} />
      <label class="lbl" for="g-t">Group name</label><input id="g-t" class="fld" maxLength={60} value={title} onInput={(e) => setTitle(e.target.value)} data-autofocus />
      <label class="lbl" for="g-a">Description</label><textarea id="g-a" class="fld" rows={2} maxLength={300} placeholder="What is this group about? (optional)" value={about} onInput={(e) => setAbout(e.target.value)} />
      <div class="lbl">Members</div><PeoplePicker sel={sel} setSel={setSel} />
    </Dialog>
  );
}, { label: 'New group', sticky: true });

// Everything shared in a chat: photos, videos and files.
openers.shared = (c) => openOverlay(({ close }) => {
  const [kind, setKind] = useState('media'), L = useInfinite((cur) => api.groupMedia({ convId: c.id, kind, before: cur }), [kind]);
  return (
    <Dialog title="Shared in this chat" close={close}>
      <div class="seg-tabs" role="tablist">{[['media', 'Photos and videos'], ['files', 'Files']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={kind === k} class={cx('tab', kind === k && 'on')} onClick={() => setKind(k)}>{l}</button>)}</div>
      {kind === 'media' ? <div class="grid in">{L.items.map((m) => <button type="button" class="tile" key={m.id} onClick={() => open('viewMedia', { m, name: m.from.name })} aria-label={'Open, sent by ' + m.from.name}><Img id={m.data.media.poster || m.data.media.id} alt="" />{m.kind === 'video' && <span class="tile-multi"><I n="play" s={18} fill /></span>}</button>)}</div>
        : L.items.map((m) => <a class="urow-main pick" key={m.id} href={'/media/' + m.data.media.id + '?download'} download={m.data.name}><span class="tag-ic sm"><I n="file" s={19} /></span><span class="urow-t"><b>{m.data.name}</b><span class="muted">{m.from.name}</span></span></a>)}
      <Sentinel L={L} empty={<Empty icon={kind === 'media' ? 'images' : 'file'} title={kind === 'media' ? 'No photos or videos yet' : 'No files yet'} />} />
    </Dialog>
  );
}, { label: 'Shared in this chat' });

const ROLE = { owner: 'Owner', admin: 'Admin', moderator: 'Moderator', member: '' }, RANK = { member: 0, moderator: 1, admin: 2, owner: 3 };
const PERM = [['send', 'Send messages'], ['info', 'Change name, photo and description'], ['add', 'Add people'], ['pin', 'Pin messages'], ['call', 'Start calls']];
openers.groupInfo = (start) => openOverlay(({ close }) => {
  const [c, setC] = useState(start), [edit, setEdit] = useState(null), [q, setQ] = useState('');
  const load = () => api.conv({ id: start.id }).then(setC, () => close());
  useEffect(() => { load(); }, []); useBus('evt', (e) => e.t === 'conv' && e.conv === start.id && load());
  const run = (p, ok) => p.then((r) => { if (ok) toast(ok); load(); return r; }, err), staff = RANK[c.role] >= 2;
  const who = (m) => {
    if (m.id === app.me.id) return;
    const over = RANK[c.role] > RANK[m.role];
    actionSheet([
      { label: 'View profile', icon: 'user', onClick: () => { close(); go('#/u/' + m.username); } },
      { label: 'Message', icon: 'chat', onClick: () => { close(); open('chatWith', m); } },
      ...['admin', 'moderator', 'member'].map((r) => staff && over && m.role !== r && RANK[c.role] > RANK[r] && { label: { admin: 'Make admin', moderator: 'Make moderator', member: 'Make regular member' }[r], icon: 'shield', onClick: () => run(api.setRole({ id: c.id, userId: m.id, role: r })) }),
      c.role === 'owner' && { label: 'Make owner', icon: 'key', onClick: async () => { if (await confirmBox({ title: `Make ${m.name} the owner?`, text: 'You become an admin. Only the new owner can undo this.', ok: 'Make owner' })) run(api.setRole({ id: c.id, userId: m.id, role: 'owner' })); } },
      RANK[c.role] > 0 && over && { label: 'Remove from group', icon: 'x', danger: true, onClick: async () => { if (await confirmBox({ title: `Remove ${m.name}?`, ok: 'Remove', danger: true })) run(api.removeMember({ id: c.id, userId: m.id })); } },
    ], m.name);
  };
  const link = c.invite && location.origin + '/#/join/' + c.invite, t = q.trim().toLowerCase();
  return (
    <Dialog title="Group details" close={close}>
      {edit ? (
        <form class="form" onSubmit={(e) => { e.preventDefault(); run(api.updateGroup({ id: c.id, title: edit.title, about: edit.about }), 'Saved').then(() => setEdit(null)); }}>
          <PhotoPick photo={c.photo} name={c.title} set={(id) => run(api.updateGroup({ id: c.id, photo: id }))} />
          <label class="lbl" for="gi-t">Group name</label><input id="gi-t" class="fld" maxLength={60} value={edit.title} onInput={(e) => setEdit({ ...edit, title: e.target.value })} />
          <label class="lbl" for="gi-a">Description</label><textarea id="gi-a" class="fld" rows={3} maxLength={300} value={edit.about} onInput={(e) => setEdit({ ...edit, about: e.target.value })} />
          <div class="row-btns"><button type="submit" class="btn primary">Save</button><button type="button" class="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>
      ) : <div class="gi"><Avatar user={{ name: c.title, username: c.title, avatar: c.photo }} size={84} /><h3>{c.title}</h3>{c.about && <p>{c.about}</p>}{c.can.info && <button type="button" class="btn ghost sm" onClick={() => setEdit({ title: c.title, about: c.about })}>Edit</button>}</div>}
      <button type="button" class="sheet-i" onClick={() => openers.shared(c)}><I n="images" s={20} /><span>Photos, videos and files</span></button>
      {staff && <label class="switch-row gi-s"><span>Public group<small class="muted">Anyone can find it in search and join.</small></span><input type="checkbox" class="switch" checked={c.public} onChange={(e) => run(api.updateGroup({ id: c.id, public: e.target.checked }), e.target.checked ? 'Anyone can join now' : 'The group is private')} /></label>}
      {staff && <section class="gi-s"><h3 class="sect">Invite link</h3>{link ? <><p class="small muted brk">{link}</p><div class="row-btns"><button type="button" class="btn ghost sm" onClick={() => copyText(link)}>Copy link</button><button type="button" class="btn ghost sm" onClick={() => run(api.inviteLink({ id: c.id, reset: true }), 'The old link no longer works')}>New link</button><button type="button" class="btn ghost sm" onClick={() => run(api.inviteLink({ id: c.id, off: true }), 'Invite link turned off')}>Turn off</button></div></> : <button type="button" class="btn ghost sm" onClick={() => run(api.inviteLink({ id: c.id }))}>Create invite link</button>}</section>}
      {staff && <details class="gi-s"><summary class="sect">Permissions</summary>{PERM.map(([k, l]) => <label class="switch-row" key={k}><span>{l}</span><select class="fld sel" value={c.perms[k]} onChange={(e) => run(api.updateGroup({ id: c.id, perms: { [k]: e.target.value } }), 'Permission changed')}><option value="all">Everyone</option><option value="moderators">Moderators and admins</option><option value="admins">Admins only</option></select></label>)}</details>}
      <h3 class="sect">{c.members.length} members</h3>
      {c.can.add && <button type="button" class="sheet-i" onClick={() => openers.addPeople(c)}><I n="plus" s={20} /><span>Add people</span></button>}
      {c.members.length > 12 && <div class="dlg-search"><I n="search" s={18} /><input type="search" placeholder="Search members" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search members" /></div>}
      {c.members.filter((m) => !t || m.name.toLowerCase().includes(t) || m.username.includes(t)).map((m) => <button type="button" class="urow-main pick" key={m.id} onClick={() => who(m)}><span class="pos"><Avatar user={m} size={42} />{m.online && <i class="on-dot" />}</span><span class="urow-t"><b class="uname">{m.name}{m.verified && <Verified k={m.verified} />}{m.id === app.me.id && ' (you)'}</b><span class="muted">@{m.username}</span></span>{ROLE[m.role] && <span class="chip">{ROLE[m.role]}</span>}</button>)}
      <button type="button" class="sheet-i danger" onClick={() => open('report', { kind: 'group', id: c.id, what: 'group' })}><I n="flag" s={20} /><span>Report group</span></button>
      <button type="button" class="sheet-i danger" onClick={async () => { if (await confirmBox({ title: 'Leave this group?', text: c.role === 'owner' && c.members.length > 1 ? 'The next admin becomes the owner.' : 'You will stop getting its messages.', ok: 'Leave', danger: true })) api.leaveGroup({ id: c.id }).then(() => { close(); go('#/messages'); toast('You left ' + c.title); }, err); }}><I n="logout" s={20} /><span>Leave group</span></button>
    </Dialog>
  );
}, { label: 'Group details' });
openers.addPeople = (c) => openOverlay(({ close }) => { const [sel, setSel] = useState([]); return <Dialog title="Add people" close={close} footer={<button type="button" class="btn primary block" disabled={!sel.length} onClick={() => api.addMembers({ id: c.id, members: sel.map((u) => u.id) }).then((r) => { close(); toast(r.added + ' added' + (r.skipped ? '. ' + r.skipped + ' only join groups made by people they follow.' : '')); }, err)}>Add</button>}><PeoplePicker sel={sel} setSel={setSel} skip={c.members.map((m) => m.id)} /></Dialog>; }, { label: 'Add people' });

export const WALLS = ['w10', 'w8', 'w9', 'w11', 'w12', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'], PROW = ['w20', 'w21', 'w22', 'w23'];
const COL = ['', '#2468e8', '#0f8f7f', '#7a4be0', '#c2347d', '#c4541a', '#2f7d32', '#475569'];
openers.chatLook = (c) => openOverlay(({ close }) => {
  const [l, setL] = useState(c.look || {}), file = useRef();
  const set = (o) => { const n = { ...l, ...o }; for (const k in n) if (!n[k]) delete n[k]; setL(n); api.setConv({ id: c.id, look: n }).catch(err); };
  return (
    <Dialog title="Wallpaper and colours" close={close}>
      <p class="muted">Only you see these changes.</p>
      <div class="lbl">Wallpaper</div><div class="walls">{['', ...WALLS, ...PROW].map((w) => <button key={w} type="button" class={cx('wall', w, (l.wall || '') === w && 'on')} aria-pressed={(l.wall || '') === w} aria-label={w ? 'Wallpaper ' + w.slice(1) : 'No wallpaper'} onClick={() => (PROW.includes(w) && !app.me.pro ? (close(), go('#/pro')) : set({ wall: w }))}>{PROW.includes(w) && !app.me.pro && <I n="crown" s={18} />}</button>)}</div>
      <div class="row-btns"><button type="button" class="btn ghost sm" onClick={() => file.current.click()}><I n="image" s={16} /> Use a photo</button><button type="button" class="btn ghost sm" onClick={() => kv.set('wall:' + c.id, null).then(() => bus.emit('wall'))}>Remove photo</button><input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; if (!f) return; try { await kv.set('wall:' + c.id, (await resizeImage(f, 1600, 0.8)).blob); bus.emit('wall'); toast('Wallpaper changed'); } catch (x) { err(x); } }} /></div>
      <div class="lbl">Bubble colour</div><div class="bgpick left">{COL.map((k) => <button key={k} type="button" class={cx('bgdot', (l.accent || '') === k && 'on')} style={{ background: k || 'var(--accent)' }} aria-pressed={(l.accent || '') === k} aria-label={k ? 'Colour ' + k : 'Standard colour'} onClick={() => set({ accent: k })} />)}</div>
      <div class="lbl">Bubble shape</div><div class="seg-tabs">{[['', 'Round'], ['soft', 'Soft'], ['square', 'Square']].map(([v, n]) => <button key={v} type="button" class={cx('tab', (l.shape || '') === v && 'on')} onClick={() => set({ shape: v })}>{n}</button>)}</div>
      <button type="button" class="btn ghost" onClick={() => { setL({}); api.setConv({ id: c.id, look: {} }).catch(err); }}>Reset to standard</button>
    </Dialog>
  );
}, { label: 'Wallpaper and colours' });

export function JoinPage({ code }) {
  const G = useLoad(() => api.invite({ code }), [code]);
  if (G.error) return <ErrorBox error={G.error} />;
  if (!G.data) return <Spinner />;
  const g = G.data;
  return <div class="card gi"><Avatar user={{ name: g.title, username: g.title, avatar: g.photo }} size={96} /><h3>{g.title}</h3><p class="muted">{g.n} {g.n === 1 ? 'member' : 'members'}</p>{g.about && <p>{g.about}</p>}<button type="button" class="btn primary" onClick={() => api.joinGroup({ code }).then((r) => go('#/messages/' + r.id), err)}>{g.joined ? 'Open group' : 'Join group'}</button></div>;
}
export { bus };
