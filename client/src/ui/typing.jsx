// Who is typing: their picture sits in the glowing ring, so you see the person and not only dots.
import { Avatar } from './common.jsx';
export function TypingPill({ users, small }) {
  const u = users.slice(0, 3); if (!u.length) return null;
  const text = users.length > 1 ? users.slice(0, 2).map((x) => x.name.split(' ')[0]).join(' and ') + (users.length > 2 ? ' and others' : '') : 'Typing...';
  return <div class={'typ' + (small ? ' sm' : '')} role="status" aria-label={(users.length > 1 ? text + ' are' : users[0].name + ' is') + ' typing'}><span class="typ-f">{u.map((x) => <span key={x.id || x.username}><Avatar user={x} size={small ? 24 : 44} /></span>)}</span><i class="typ-l" /><span class="typ-d"><i /><i /><i /></span><b>{text}</b></div>;
}
