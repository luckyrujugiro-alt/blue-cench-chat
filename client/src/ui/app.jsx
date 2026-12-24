import { useState, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, doLogout, saveMe } from '../api.js';
import { app, bus, useBus, nav, go, closePost, overlays, openers, open, toast, getThemePref, setThemePref, routeKey } from '../state.js';
import { cx, Avatar, Mark, Word, Verified, GradientDefs } from './common.jsx';
import { Rail, askOnce } from './dash.jsx';
import { Scene, Festive } from './fx.jsx';
import { GiftShow } from './gifts.jsx';
import { StoriesBar, StoriesPage } from './storybar.jsx';
import { ProPage, ProCard, ProWatch } from './pro.jsx';
import { Studio } from './studio.jsx';
import { KeptPage, FxShow } from './tools.jsx';
import './cards.jsx';
import { hasLock, lockNow } from './lock.jsx';
import './camera.jsx';
import './song.jsx';
import { BusinessPage, ShopPage, ProductPage } from './business.jsx';
import { StatsPage, RewardsPage } from './stats.jsx';
import { HelpPage } from './help.jsx';
import './invite.jsx';
import { NearbyPage } from './nearby.jsx';
import { actionSheet } from './overlays.jsx';
import { HomePage } from './feed.jsx';
import { ExplorePage, TagPage, SavedPage } from './explore.jsx';
import { ProfilePage } from './profile.jsx';
import { PostView } from './post.jsx';
import { MessagesPage } from './messages.jsx';
import { NotificationsPage } from './notifications.jsx';
import { SettingsPage } from './settings.jsx';
import { AdminPage } from './admin.jsx';
import { CallsPage } from './callui.jsx';
import { JoinPage } from './group.jsx';
import { VerifyPage } from './auth.jsx';
import './dialogs.jsx';
import './stories.jsx';
import './composer.jsx';

let badgeBusy = false;
export async function refreshBadges() {
  if (!app.me || badgeBusy) return;
  badgeBusy = true;
  try {
    app.badges = await api.badges();
    // An admin may have just been made, or lost, admin rights: keep the signed-in user in step.
    if (app.badges.role !== app.me.role) { app.me = { ...app.me, role: app.badges.role, admin: app.badges.admin }; saveMe(); }
    bus.emit('badges');
    const n = app.badges.notifs + app.badges.messages + app.badges.requests;
    document.title = (n > 0 ? '(' + n + ') ' : '') + 'Blue Cench';
  } catch {} finally { badgeBusy = false; }
}

function createMenu() {
  actionSheet([
    { label: 'Post', icon: 'image', onClick: () => open('composer') },
    { label: 'Story', icon: 'camera', onClick: () => open('storyComposer') },
    { label: 'Group', icon: 'users', onClick: () => open('newGroup') },
  ], 'Create');
}
function moreMenu() {
  const light = document.documentElement.dataset.theme === 'light';
  actionSheet([
    { label: 'Create a post, story or group', icon: 'plus-square', onClick: () => createMenu() },
    { label: 'Design studio', icon: 'palette', onClick: () => go('#/studio') },
    { label: 'Kept for you', icon: 'star', onClick: () => go('#/kept') },
    { label: 'My notes', icon: 'edit', onClick: () => api.selfChat().then((r) => go('#/messages/' + r.id), (e) => toast(e.message, 'error')) },
    { label: 'Send an idea', icon: 'spark', onClick: () => open('idea') },
    hasLock() && { label: 'Lock now', icon: 'lock', onClick: lockNow },
    { label: 'Cench Pro', icon: 'crown', onClick: () => go('#/pro') },
    { label: 'Invite people', icon: 'link', onClick: () => open('invite') },
    { label: 'Nearby, offline chat', icon: 'bt', onClick: () => go('#/nearby') },
    { label: 'Calls', icon: 'phone', onClick: () => go('#/calls') },
    { label: 'Your statistics', icon: 'chart', onClick: () => go('#/stats') },
    { label: 'Achievements', icon: 'award', onClick: () => go('#/rewards') },
    { label: 'Shops and products', icon: 'bag', onClick: () => go('#/shop') },
    { label: 'Saved', icon: 'bookmark', onClick: () => go('#/saved') },
    { label: 'Settings', icon: 'sliders', onClick: () => go('#/settings') },
    { label: 'Help', icon: 'info', onClick: () => go('#/help') },
    { label: light ? 'Dark mode' : 'Light mode', icon: light ? 'moon' : 'sun', onClick: () => setThemePref(light ? 'dark' : 'light') },
    app.me.admin && { label: app.me.role === 'founder' ? 'Founder dashboard' : 'Moderation', icon: 'shield', onClick: () => go('#/admin') },
    { label: 'Log out', icon: 'logout', danger: true, onClick: doLogout },
  ], '@' + app.me.username);
}
// Search is always at hand on large screens. Typing opens the results in Explore.
function TopBar({ name, b }) {
  const [v, setV] = useState(app.q || '');
  useBus('q', (x) => setV(x));
  const set = (x) => { app.q = x; setV(x); bus.emit('q', x); if (x && nav.route.name !== 'explore') go('#/explore'); };
  const ref = useRef(), light = document.documentElement.dataset.theme === 'light';
  useEffect(() => { const f = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  return (
    <header class="tbar">
      <label class="searchbar"><I n="search" s={18} /><input ref={ref} type="search" placeholder="Search people, messages..." value={v} onFocus={() => bus.emit('qfocus', true)} onInput={(e) => set(e.target.value)} aria-label="Search" />{v && <button type="button" class="ibtn sm" onClick={() => set('')} aria-label="Clear search"><I n="x" s={16} /></button>}<kbd>Ctrl + K</kbd></label>
      <button type="button" class="ibtn rnd" onClick={createMenu} aria-label="Create"><I n="plus" /></button>
      <button type="button" class="ibtn rnd" onClick={() => setThemePref(light ? 'dark' : 'light')} aria-label={light ? 'Dark mode' : 'Light mode'}><I n={light ? 'moon' : 'sun'} /></button>
      <a class={cx('ibtn rnd pos', name === 'notifications' && 'on')} href="#/notifications" aria-label="Notifications"><I n="bell" />{b.notifs + b.requests > 0 && <i class="bdg">{b.notifs + b.requests}</i>}</a>
      {document.fullscreenEnabled && <button type="button" class="ibtn rnd" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}))} aria-label="Full screen"><I n="expand" s={20} /></button>}
    </header>
  );
}

function NavItem({ to, icon, label, on, badge, onClick }) {
  return (
    <a class={cx('nv', on && 'on')} href={to} aria-current={on ? 'page' : undefined} onClick={onClick}>
      <span class="nv-ic">
        <I n={icon} s={24} sw={on ? 2.2 : 1.8} />
        </span>
      <span class="nv-l">{label}</span>{badge > 0 && <i class="nv-b" aria-label={badge + ' new'}>{badge > 99 ? '99+' : badge}</i>}
    </a>
  );
}

function PostModal({ id }) {
  useEffect(() => {
    const on = (e) => { if (e.key === 'Escape' && !overlays.length) closePost(); };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  return (
    <div class="pv-back" onMouseDown={(e) => e.target === e.currentTarget && closePost()}>
      <button type="button" class="pv-x" onClick={closePost} aria-label="Close"><I n="x" s={28} /></button>
      <div class="pv-wrap" role="dialog" aria-modal="true" aria-label="Post"><PostView id={id} modal /></div>
    </div>
  );
}

// Says when the app is offline, and stays quiet for short hiccups.
function ConnBar() {
  const [off, setOff] = useState(false);
  useBus('online', (v) => { if (v) setOff(false); });
  useEffect(() => { const t = setInterval(() => { miss.current = app.online ? 0 : miss.current + 1; if (miss.current > 2) setOff(true); }, 1000); return () => clearInterval(t); }, []);
  const miss = useRef(0);
  return off ? <div class="conn" role="status">You are offline. Saved chats still open, and new messages are sent when you are back.</div> : null;
}

const scrolls = new Map();
let curKey = null;

export function Shell() {
  const [, tick] = useState(0);
  const rerender = () => tick((n) => n + 1);
  useBus('route', rerender);
  useBus('me', rerender);
  useBus('badges', rerender);
  useBus('online', rerender);
  useBus('theme', rerender);
  useBus('overlays', rerender);
  useBus('shell', rerender);
  const route = nav.route;
  const under = route.name === 'post' ? nav.bg : route;
  const underKey = under ? routeKey(under) : 'post';
  const modal = route.name === 'post' && !!nav.bg;

  useEffect(() => {
    const onScroll = () => { if (curKey && !document.documentElement.classList.contains('lock')) scrolls.set(curKey, window.scrollY); };
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);
  useLayoutEffect(() => {
    curKey = underKey;
    window.scrollTo(0, scrolls.get(underKey) || 0);
  }, [underKey]);
  useEffect(() => {
    document.documentElement.classList.toggle('lock', overlays.length > 0 || modal);
  });
  useEffect(() => {
    refreshBadges();
    const t = setInterval(refreshBadges, 30000);
    const lk = bus.on('look', rerender);
    const vis = () => document.visibilityState === 'visible' && refreshBadges();
    document.addEventListener('visibilitychange', vis);
    return () => { lk(); clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const bt = useRef(0);
  useBus('evt', async (e) => { if (e.t === 'me') try { app.me = await api.me(); saveMe(); bus.emit('me'); } catch {} });
  useBus('evt', (e) => { if (['msg', 'notif', 'badges', 'conv'].includes(e.t)) { clearTimeout(bt.current); bt.current = setTimeout(refreshBadges, 200); } });
  useBus('hello', refreshBadges);
  useBus('badges-refresh', refreshBadges);

  const b = app.badges;
  const name = under ? under.name : '';
  const me = app.me;
  const onHome = name === 'home';
  const mineProfile = name === 'profile' && under.username === me.username;
  const homeTap = (e) => { if (onHome && !modal) { e.preventDefault(); bus.emit('home-tap'); } };
  useEffect(() => { askOnce(); }, []);
  const wide = ['stats', 'rewards', 'shop', 'business', 'product', 'help', 'stories', 'pro', 'studio', 'kept'].includes(name) || name === 'profile' || name === 'explore' || name === 'tag' || name === 'saved' || name === 'settings' || name === 'admin';

  let page = null;
  if (under) {
    if (name === 'explore') page = <ExplorePage key="explore" />;
    else if (name === 'messages') page = <MessagesPage key="messages" id={under.id} only={under.only} />;
    else if (name === 'notifications') page = <NotificationsPage key="notifications" />;
    else if (name === 'saved') page = <SavedPage key="saved" />;
    else if (name === 'profile') page = <ProfilePage key={'p' + under.username} username={under.username} />;
    else if (name === 'tag') page = <TagPage key={'t' + under.tag} tag={under.tag} />;
    else if (name === 'settings') page = <SettingsPage key="settings" />;
    else if (name === 'admin') page = <AdminPage key="admin" />;
    else if (name === 'stories') page = <StoriesPage key="stories" />;
    else if (name === 'pro') page = <ProPage key="pro" />;
    else if (name === 'kept') page = <KeptPage key="kept" />;
    else if (name === 'studio') page = <Studio key="studio" />;
    else if (name === 'stats') page = <StatsPage key="stats" />;
    else if (name === 'rewards') page = <RewardsPage key="rewards" />;
    else if (name === 'shop') page = <ShopPage key="shop" />;
    else if (name === 'business') page = <BusinessPage key="business" />;
    else if (name === 'product') page = <ProductPage key={'pr' + under.id} id={under.id} />;
    else if (name === 'help') page = <HelpPage key="help" />;
    else if (name === 'nearby') page = <NearbyPage key="nearby" />;
    else if (name === 'calls') page = <CallsPage key="calls" />;
    else if (name === 'join') page = <JoinPage key={'j' + under.id} code={under.id} />;
    else if (name === 'verify') page = <VerifyPage token={under.id} />;
  }
  return (
    <div class={cx('shell', modal && 'is-modal', ((name === 'messages' && under.id) || (name === 'nearby' && app.nbOpen)) && 'in-chat')}>
      <GradientDefs /><Scene /><Festive /><ProWatch /><GiftShow /><FxShow />
      <nav class="side" aria-label="Main">
        <a class="brand-c" href="#/" onClick={homeTap} aria-label="Blue Cench home"><Mark size={58} glow /><span class="brand-t"><b>Cench <Verified k={true} /></b><small>Connect Beyond The Internet</small></span></a>
        <div class="side-n">
        <NavItem to="#/messages" icon="chat" label="Chats" on={name === 'messages' && !under.only} badge={b.messages} />
        <NavItem to="#/" icon="home" label="Home" on={onHome} onClick={homeTap} />
        <NavItem to="#/groups" icon="users" label="Groups" on={name === 'messages' && under.only === 'group'} />
        <NavItem to="#/calls" icon="phone" label="Calls" on={name === 'calls'} />
        <NavItem to="#/stories" icon="images" label="Stories" on={name === 'stories'} />
        <NavItem to="#/nearby" icon="bt" label="Nearby" on={name === 'nearby'} />
        <NavItem to="#/explore" icon="compass" label="Explore" on={name === 'explore' || name === 'tag'} />
        <NavItem to="#/shop" icon="store" label="Marketplace" on={['shop', 'business', 'product'].includes(name)} />
        <NavItem to="#/settings" icon="sliders" label="Settings" on={name === 'settings'} />
        {me.role === 'founder' && <NavItem to="#/admin" icon="chart" label="Dashboard" on={name === 'admin'} />}
        <button type="button" class="nv more" onClick={moreMenu}><span class="nv-ic"><I n="more" s={24} /></span><span class="nv-l">More</span></button>
        </div>
        <ProCard />
        <a class={cx('side-me', mineProfile && 'on')} href={'#/u/' + me.username} aria-label="Your profile"><span class="pos"><Avatar user={me} size={48} />{app.online && <i class="on-dot" />}</span><span class="side-t"><b>{me.name}{me.verified && <Verified k={me.verified} />}</b><small class={cx(app.online && 'live')}>{app.online ? 'Online' : 'Offline'}</small></span><I n="right" s={20} /></a>
      </nav>

      <header class="top">
        <a class="logo" href="#/" onClick={homeTap} aria-label="Blue Cench home"><Mark size={30} /><span class="logo-t"><Word /></span></a>
        <a class="ibtn pos" href="#/notifications" aria-label="Notifications"><I n="bell" s={24} />{b.notifs + b.requests > 0 && <i class="bdg">{b.notifs + b.requests}</i>}</a>
      </header>

      <main class={cx('main', name === 'messages' && 'deck', (name === 'messages' || name === 'nearby') && 'on-msgs')}>
        <ConnBar />
        <TopBar name={name} b={b} />
        {name === 'messages' && matchMedia('(min-width:768px)').matches && <StoriesBar />}
        <div class={cx('cols', onHome && 'has-rail', (name === 'messages' || name === 'nearby') && 'is-msgs')}>
          <div class={cx('page', 'pg-home', !onHome && 'hid')}><HomePage /></div>
          {page && <div class={cx('page', wide && 'wide', (name === 'messages' || name === 'nearby') && 'full')}>{page}</div>}
          {route.name === 'post' && !modal && <div class="page"><PostView key={route.id} id={route.id} /></div>}
          {onHome && <Rail />}
        </div>
      </main>

      <nav class="tabbar" aria-label="Main">
        <a class={cx('tb', onHome && 'on')} href="#/" onClick={homeTap} aria-label="Home"><I n="home" s={26} sw={onHome ? 2.5 : 1.8} /></a>
        <a class={cx('tb', name === 'explore' && 'on')} href="#/explore" aria-label="Explore"><I n="compass" s={26} sw={name === 'explore' ? 2.5 : 1.8} /></a>
        <button type="button" class="tb" onClick={createMenu} aria-label="Create"><I n="plus-square" s={26} /></button>
        <a class={cx('tb pos', name === 'messages' && 'on')} href="#/messages" aria-label="Chats"><I n="chat" s={26} sw={name === 'messages' ? 2.5 : 1.8} />{b.messages > 0 && <i class="bdg">{b.messages}</i>}</a>
        <a class={cx('tb', mineProfile && 'on')} href={'#/u/' + me.username} aria-label="Profile"><Avatar user={me} size={28} /></a>
        <button type="button" class="tb" onClick={moreMenu} aria-label="More"><I n="menu" s={26} /></button>
      </nav>

      {modal && <PostModal id={route.id} />}
    </div>
  );
}
