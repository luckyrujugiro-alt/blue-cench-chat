// The rules of polls, lists, events and games. Used by the server, and by the app itself when there is no internet.
export const bad = (m) => Object.assign(new Error(m), { card: true });
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const LINES = { xo: [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]], four: [] };
for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) { const l = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]); if (l.every(([y, x]) => y < 6 && x >= 0 && x < 7)) LINES.four.push(l.map(([y, x]) => y * 7 + x)); }
export function playCard(d, uid, name, v) { // changes d, or says why not
  if (d.type === 'poll') { const p = [...new Set((Array.isArray(v) ? v : [v]).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < d.opts.length); if (p.length) d.votes[uid] = d.multi ? p : [p[0]]; else delete d.votes[uid]; return; }
  if (d.type === 'event') { if (['yes', 'maybe', 'no'].includes(v)) d.votes[uid] = v; else delete d.votes[uid]; return; }
  if (d.type === 'list') { if (v?.add) { const x = clean(v.add, 120); if (!x) return; if (d.items.length >= 40) throw bad('This list is full.'); d.items.push({ x, by: null }); return; } const it = d.items[v?.i]; if (!it) throw bad('That line is gone.'); it.by = it.by ? null : name; return; }
  if (d.type === 'xo' || d.type === 'four') {
    if (v === 'again') { if (d.win === null) throw bad('Finish this game first.'); if (!d.p.includes(uid)) throw bad('Only the players can start again.'); d.b.fill(0); d.win = null; d.line = undefined; d.p.reverse(); d.turn = 0; return; }
    if (d.win !== null) throw bad('This game is over.');
    if (!d.p.includes(uid) && d.p[1] === null) d.p[1] = uid;
    if (d.p[d.turn] !== uid) throw bad(d.p.includes(uid) ? 'Wait for your turn.' : 'Two people are already playing.');
    let i = Number(v); if (!Number.isInteger(i)) throw bad('Choose a place on the board.');
    if (d.type === 'four') { if (i < 0 || i > 6) throw bad('Choose a column.'); i += 35; while (i >= 0 && d.b[i]) i -= 7; if (i < 0) throw bad('That column is full.'); }
    if (d.b[i] !== 0) throw bad('That place is taken.');
    d.b[i] = d.turn + 1; const l = LINES[d.type].find((l) => l.every((k) => d.b[k] === d.turn + 1));
    if (l) { d.win = d.turn; d.line = l; } else if (d.b.every(Boolean)) d.win = -1; else d.turn = 1 - d.turn; return;
  }
  throw bad('Nothing to do here.');
}
// Offline: a card that comes from another device is rebuilt field by field, so nothing unexpected gets in.
export function readCard(d) {
  const T = (x, n) => clean(x, n), L = (a, m, n) => (Array.isArray(a) ? a : []).slice(0, m).map((x) => T(x, n)), int = (x, hi) => Math.min(hi, Math.max(0, x | 0)), t = d?.type;
  if (t === 'poll') return { type: t, q: T(d.q, 200), opts: L(d.opts, 10, 80), multi: !!d.multi, votes: {} };
  if (t === 'list') return { type: t, q: T(d.q, 100), items: (Array.isArray(d.items) ? d.items : []).slice(0, 40).map((x) => ({ x: T(x?.x, 120), by: null })) };
  if (t === 'event') return { type: t, q: T(d.q, 100), when: Number(d.when) || 0, place: T(d.place, 120), votes: {} };
  if (t === 'dice') { const s = int(d.s, 100) || 6; return { type: t, s, got: (Array.isArray(d.got) ? d.got : []).slice(0, 6).map((x) => Math.max(1, int(x, s))) }; }
  if (t === 'coin') return { type: t, got: int(d.got, 1) };
  if (t === 'pick') { const opts = L(d.opts, 30, 60); return { type: t, opts, got: int(d.got, Math.max(0, opts.length - 1)) }; }
  if (t === 'xo' || t === 'four') return { type: t, b: Array(t === 'xo' ? 9 : 42).fill(0), p: [T(d.p?.[0], 40), d.p?.[1] ? T(d.p[1], 40) : null], turn: 0, win: null };
  return null;
}
