import { useState } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api } from '../api.js';
import { app, bus, useBus, useLoad, useInfinite, open, go, toast } from '../state.js';
import { worn } from '../lib/look.js';
import { cx, Img, nm, ProTag, Mood, Avatar, Verified, Spinner, Empty, ErrorBox, FollowButton, copyText } from './common.jsx';
import { actionSheet, confirmBox } from './overlays.jsx';
import { PostGrid } from './explore.jsx';
import { ProductGrid, Contact } from './business.jsx';
import { Badge, BADGE_NAME } from './stats.jsx';
import { Rich } from '../lib/rich.jsx';
import { count } from '../lib/format.js';
import { num3 } from './auth.jsx';

function Highlights({ u, self }) {
  const H = useLoad(() => api.highlights({ userId: u.id }), [u.id]);
  useBus('highlights', () => H.reload());
  const items = H.data ? H.data.items : [];
  if (!items.length && !self) return null;
  return (
    <div class="hl" role="list" aria-label="Highlights">
      {items.map((hl) => (
        <button key={hl.id} type="button" class="hl-i" role="listitem" onClick={() => open('highlight', { id: hl.id })}>
          <span class="hl-c">
            {hl.cover && hl.cover.media ? <Img id={hl.cover.media.poster || hl.cover.media.id} alt="" class={'f-' + (hl.cover.media.filter || 'none')} /> : <span class={cx('hl-bg', hl.cover && hl.cover.bg)} />}
          </span>
          <span class="hl-t">{hl.title}</span>
        </button>
      ))}
      {self && (
        <button type="button" class="hl-i" onClick={() => open('newHighlight')}>
          <span class="hl-c new"><I n="plus" s={26} /></span>
          <span class="hl-t">New</span>
        </button>
      )}
    </div>
  );
}

function ProfileBody({ u, reload }) {
  const self = u.relation === 'self';
  const [tab, setTab] = useState('posts');
  const L = useInfinite((cur) => (tab === 'saved' ? api.saved({ offset: cur || 0 }) : api.userPosts({ userId: u.id, before: cur })), [u.id, tab, u.visible], { posts: true });
  async function toggleBlock() {
    if (u.blocked) {
      try { await api.unblock({ userId: u.id }); toast('Unblocked @' + u.username); reload(); } catch (e) { toast(e.message, 'error'); }
      return;
    }
    if (!(await confirmBox({ title: 'Block @' + u.username + '?', text: 'They will not be able to find your profile or posts, and you will stop following each other.', ok: 'Block', danger: true }))) return;
    try { await api.block({ userId: u.id }); toast('Blocked @' + u.username); reload(); } catch (e) { toast(e.message, 'error'); }
  }
  const menu = () =>
    actionSheet(
      [
        { label: 'Copy profile link', icon: 'link', onClick: () => copyText(location.origin + location.pathname + '#/u/' + u.username) },
        !self && { label: u.blocked ? 'Unblock' : 'Block', icon: 'slash', danger: !u.blocked, onClick: toggleBlock },
        !self && { label: 'Report', icon: 'flag', danger: true, onClick: () => open('report', { kind: 'user', id: u.id, what: 'account' }) },
      ],
      '@' + u.username
    );
  const emojiFace = () => open('emojiFace');
  const facts = [u.num && ['hash', 'Cench number', num3(u.num), () => copyText(u.num, 'Number copied')], u.website && ['link', 'Website', u.website.replace(/^https?:\/\//, ''), u.website], ['clock', 'Joined', new Date(u.joined).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })]].filter(Boolean);
  const showStories = () => open('stories', { userId: u.id });
  return (
    <div class="prof">
      <div class={cx('cover', !u.cover && 'none', worn(u, 'page') && 'pg-c pc-' + worn(u, 'page'))}>{u.cover && <Img id={u.cover} alt="" />}{self && <a class="ibtn cover-b" href="#/settings" aria-label="Change cover photo"><I n="camera" s={18} /></a>}</div>
      <header class="prof-h">
        <div class="prof-av">
          {u.ring > 0 ? (
            <button type="button" class="av-btn" onClick={showStories} aria-label={'View the story of ' + u.username}><Avatar user={u} size={132} ring={u.ring} /></button>
          ) : (
            <Avatar user={u} size={132} />
          )}
          {self && <button type="button" class="face-b" onClick={emojiFace} aria-label="Use an emoji as your picture">😎</button>}
        </div>
        <div class="prof-main">
          <div class="prof-row">
            <h1 class="prof-un"><span class={nm(u)}>{u.name}</span>{u.verified && <Verified k={u.verified} />}<ProTag u={u} s={18} />{u.founder && <span class="fndr"><I n="star" s={13} fill /> Founder</span>}<small>@{u.username}</small></h1>
            <div class="prof-btns">
              {self ? (
                <>
                  <a class="btn ghost" href="#/settings">Edit profile</a>
                  <a class="btn ghost" href="#/studio">Design</a>
                  <a class="btn ghost" href="#/stats">Statistics</a>
                </>
              ) : u.blocked ? (
                <button type="button" class="btn ghost" onClick={toggleBlock}>Unblock</button>
              ) : (
                <>
                  <FollowButton user={u} relation={u.relation} />
                  <button type="button" class="btn ghost" onClick={() => open('chatWith', u)}>Message</button>
                  <button type="button" class="ibtn" onClick={() => open('callUser', { user: u, kind: 'audio' })} aria-label={'Call ' + u.username}><I n="phone" s={20} /></button>
                  <button type="button" class="ibtn" onClick={() => open('callUser', { user: u, kind: 'video' })} aria-label={'Video call ' + u.username}><I n="video" s={20} /></button>
                </>
              )}
              <button type="button" class="ibtn" onClick={menu} aria-label="More options"><I n="more" /></button>
            </div>
          </div>
          <ul class="stats">
            <li><b>{count(u.posts)}</b> {u.posts === 1 ? 'post' : 'posts'}</li>
            <li>{u.visible ? <button type="button" onClick={() => open('followers', u)}><b>{count(u.followers)}</b> {u.followers === 1 ? 'follower' : 'followers'}</button> : <span><b>{count(u.followers)}</b> followers</span>}</li>
            <li>{u.visible ? <button type="button" onClick={() => open('following', u)}><b>{count(u.following)}</b> following</button> : <span><b>{count(u.following)}</b> following</span>}</li>
          </ul>
          <div class="prof-bio">
            {u.deco?.mood && <span class="mood-t">{u.deco.mood.e} {u.deco.mood.t}</span>}
            {u.biz && <span class="chip">{u.biz.category || 'Business'}</span>}
            {u.followedBy && !self && <span class="chip">Follows you</span>}
            {u.mutual && u.mutual.length > 0 && <p class="muted small">Followed by {u.mutual.map((m, i) => <>{i > 0 && ', '}<a class="uname" href={'#/u/' + m.username}>{m.username}</a></>)}{u.mutualCount > u.mutual.length && ' and ' + (u.mutualCount - u.mutual.length) + ' more'}</p>}
            {u.bio && <p><Rich text={u.bio} /></p>}
            {u.links?.length > 0 && <div class="plinks">{u.links.map((l) => <a key={l.u} href={l.u} target="_blank" rel="noopener noreferrer nofollow"><I n="link" s={15} />{l.t}</a>)}</div>}
            {u.visible && <Contact b={u.biz && { ...u.biz, category: '' }} />}
            {u.badges?.length > 0 && <div class="medal-row">{u.badges.map((k) => <a key={k} href={self ? '#/rewards' : undefined} title={BADGE_NAME[k]} aria-label={'Badge: ' + BADGE_NAME[k]}><Badge k={k} s={15} /></a>)}</div>}
          </div>
        </div>
      </header>
      {u.visible && <div class="facts">{facts.map(([i, l, v, a]) => typeof a === 'string' ? <a key={l} href={a} target="_blank" rel="noopener noreferrer nofollow"><I n={i} s={18} /><span><small>{l}</small><b>{v}</b></span></a> : a ? <button key={l} type="button" onClick={a}><I n={i} s={18} /><span><small>{l}</small><b>{v}</b></span></button> : <div key={l}><I n={i} s={18} /><span><small>{l}</small><b>{v}</b></span></div>)}</div>}
      {u.visible && <Highlights u={u} self={self} />}
      {u.visible ? (
        <>
          {(self || u.biz) && (
            <div class="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'posts'} class={cx('tab', tab === 'posts' && 'on')} onClick={() => setTab('posts')}><I n="grid" s={18} /> Posts</button>
              {u.biz && <button type="button" role="tab" aria-selected={tab === 'products'} class={cx('tab', tab === 'products' && 'on')} onClick={() => setTab('products')}><I n="bag" s={18} /> Products</button>}
              {self && <button type="button" role="tab" aria-selected={tab === 'saved'} class={cx('tab', tab === 'saved' && 'on')} onClick={() => setTab('saved')}><I n="bookmark" s={18} /> Saved</button>}
            </div>
          )}
          {tab === 'products' ? <ProductGrid owner={u.id} empty={<Empty icon="bag" title="No products yet">{self && <a class="btn primary" href="#/business">Add a product</a>}</Empty>} /> : <PostGrid
            L={L}
            empty={
              <Empty icon={tab === 'saved' ? 'bookmark' : 'camera'} title={tab === 'saved' ? 'Nothing saved yet' : self ? 'Share your first post' : 'No posts yet'} text={self && tab === 'posts' ? 'Photos, videos and text you share appear here.' : undefined}>
                {self && tab === 'posts' && <button type="button" class="btn primary" onClick={() => open('composer')}>Create a post</button>}
              </Empty>
            }
          />}
        </>
      ) : u.blocked ? (
        <Empty icon="slash" title={'You blocked @' + u.username} text="They cannot see your profile or message you. Unblock them to see their photos again." />
      ) : (
        <Empty icon="lock" title="This account is private" text="Follow this account to see their photos and stories." />
      )}
    </div>
  );
}

export function ProfilePage({ username }) {
  const P = useLoad(() => api.user({ username }), [username]);
  useBus('rel', (d) => P.data && d.userId === P.data.id && P.set((p) => ({ ...p, relation: d.relation, followers: d.followers != null ? d.followers : p.followers, visible: p.visible || d.relation === 'following' || !p.private })));
  useBus('me', () => { if (app.me && P.data && P.data.id === app.me.id) P.reload(); });
  useBus('seen', () => P.data && P.reload());
  useBus('newpost', () => app.me && P.data && P.data.id === app.me.id && P.reload());
  if (P.error && !P.data) {
    return (
      <div class="prof">
        <Empty icon="user" title="This page isn't available" text="The link may be broken, or the account may not exist.">
          <a class="btn primary" href="#/">Back to home</a>
        </Empty>
      </div>
    );
  }
  if (!P.data) return <div class="prof"><Spinner /></div>;
  return <ProfileBody u={P.data} reload={P.reload} />;
}
