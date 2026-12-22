// Text with #tags, @mentions, links and, in chats, *bold* _italic_ __underline__ ~strike~ `mono`. Never uses innerHTML.
const LINKS = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"*_~`])|((?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_]{1,50})|((?<![\w.])@[a-zA-Z0-9][a-zA-Z0-9._]{1,28}[a-zA-Z0-9])/gu;
const E = '(?=$|[\\s.,;:!?)\\]"\'*_~])', S = '(?<=^|[\\s(\\["\'*_~])';
const MARKS = [['`', /`([^`\n]+)`/, 'code'], ['__', new RegExp(S + '__(?=\\S)([^\\n]+?)(?<=\\S)__' + E), 'u'], ['*', new RegExp(S + '\\*(?=\\S)([^*\\n]+?)(?<=\\S)\\*' + E), 'b'], ['_', new RegExp(S + '_(?=[^\\s_])([^_\\n]+?)(?<=\\S)_' + E), 'i'], ['~', new RegExp(S + '~(?=\\S)([^~\\n]+?)(?<=\\S)~' + E), 's']];

function links(s, key) {
  const out = []; let last = 0, k = 0;
  for (const m of s.matchAll(LINKS)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0], href = m[1] ? t : m[2] ? '#/tag/' + encodeURIComponent(t.slice(1).toLowerCase()) : '#/u/' + t.slice(1).toLowerCase();
    out.push(m[1] ? <a key={key + k++} class="lnk" href={href} target="_blank" rel="noopener noreferrer nofollow">{t}</a> : <a key={key + k++} class="lnk" href={href}>{t}</a>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
function marks(s, key) {
  if (!/[*_~`]/.test(s)) return links(s, key);
  let best = null;
  for (const [, re, tag] of MARKS) { const m = re.exec(s); if (m && (!best || m.index < best.m.index)) best = { m, tag }; }
  // a link in front wins, so underscores inside an address are left alone
  LINKS.lastIndex = 0; const l = LINKS.exec(s); LINKS.lastIndex = 0;
  if (l && (!best || l.index < best.m.index)) { const end = l.index + l[0].length; return [...(l.index ? [s.slice(0, l.index)] : []), ...links(s.slice(l.index, end), key + 'l'), ...(end < s.length ? marks(s.slice(end), key + 'r') : [])]; }
  if (!best) return [s];
  const { m, tag: T } = best, end = m.index + m[0].length;
  return [...(m.index ? [s.slice(0, m.index)] : []), <T key={key + m.index}>{T === 'code' ? m[1] : marks(m[1], key + 'i')}</T>, ...(end < s.length ? marks(s.slice(end), key + 'r') : [])];
}
export const Rich = ({ text, fmt }) => <>{(fmt ? marks : links)(String(text || ''), 'k')}</>;
export const plain = (s) => String(s || '').replace(/(^|\s)(__|[*_~`])(\S[^\n]*?)\2(?=\s|$|[.,!?])/g, '$1$3');
