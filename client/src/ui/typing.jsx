// Who is typing: their picture sits in the glowing ring, so you see the person and not only dots.
import { Avatar } from './common.jsx';
import { pref } from '../state.js';
export function TypingPill({ users, small }) {
  const u = users.slice(0, 3); if (!u.length) return null;
  const text = users.length > 1 ? users.slice(0, 2).map((x) => x.name.split(' ')[0]).join(' and ') + (users.length > 2 ? ' and others' : '') : 'Typing...';
  const st = pref('typ', 'face');
  return <div class={'typ' + (small ? ' sm' : '') + (st !== 'face' ? ' ty-' + st : '')} role="status" aria-label={(users.length > 1 ? text + ' are' : users[0].name + ' is') + ' typing'}><span class="typ-f">{u.map((x) => <span key={x.id || x.username}><Avatar user={x} size={small ? 24 : 44} /></span>)}</span><i class="typ-l" /><span class="typ-d"><i /><i /><i /></span>{st === 'pen' && <svg class="typ-pen" viewBox="0 0 60 24" aria-hidden="true"><path d="M3 16c6-14 10-14 9-3s5 6 8-1 6-6 6 0 5 5 8-1 5-5 6 0 4 5 15 0" /></svg>}<b>{text}</b></div>;
}
