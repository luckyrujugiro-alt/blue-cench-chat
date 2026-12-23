// Makes a card on this device, for offline chats. The device that sends it rolls the dice.
const rnd = (n) => { const a = new Uint32Array(1), top = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= top); return a[0] % n; };
export function newCard(me, c, other) {
  const t = c.type;
  if (t === 'poll') return { ...c, votes: {} }; if (t === 'list') return { ...c, q: c.q || 'List', items: c.items.map((x) => ({ x, by: null })) }; if (t === 'event') return { ...c, votes: {} };
  if (t === 'dice') { const s = c.s || 6; return { type: t, s, got: Array.from({ length: c.n || 1 }, () => 1 + rnd(s)) }; }
  if (t === 'coin') return { type: t, got: rnd(2) }; if (t === 'pick') return { type: t, opts: c.opts, got: rnd(c.opts.length) };
  return { type: t, b: Array(t === 'xo' ? 9 : 42).fill(0), p: [me, other || null], turn: 0, win: null };
}
