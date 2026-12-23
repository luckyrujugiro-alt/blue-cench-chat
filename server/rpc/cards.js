// Things people do together inside a chat: polls, lists, events, dice and two small games. The server keeps score and rolls the dice.
import crypto from 'node:crypto';
import { bad, clean } from '../util.js';
import * as core from './cards-core.js';
const lines = (a, max, len) => [...new Set((Array.isArray(a) ? a : []).map((x) => clean(x, len, true)).filter(Boolean))].slice(0, max);
export function newCard(uid, c, other) {
  const t = c?.type;
  if (t === 'poll') { const q = clean(c.q, 200, true), opts = lines(c.opts, 10, 80); if (!q || opts.length < 2) throw bad('A poll needs a question and at least two answers.'); return { type: t, q, opts, multi: !!c.multi, votes: {} }; }
  if (t === 'list') { const q = clean(c.q, 100, true) || 'List', items = lines(c.items, 40, 120); if (!items.length) throw bad('Add at least one thing to the list.'); return { type: t, q, items: items.map((x) => ({ x, by: null })) }; }
  if (t === 'event') { const q = clean(c.q, 100, true), when = Math.floor(Number(c.when) || 0); if (!q || !(when > Date.now() - 6e4 && when < Date.now() + 3 * 366 * 864e5)) throw bad('An event needs a name and a time in the future.'); return { type: t, q, when, place: clean(c.place, 120, true), votes: {} }; }
  if (t === 'dice') { const n = Math.min(6, Math.max(1, c.n | 0 || 1)), s = [2, 4, 6, 8, 10, 12, 20, 100].includes(c.s) ? c.s : 6; return { type: t, s, got: Array.from({ length: n }, () => crypto.randomInt(1, s + 1)) }; }
  if (t === 'coin') return { type: t, got: crypto.randomInt(2) };
  if (t === 'pick') { const opts = lines(c.opts, 30, 60); if (opts.length < 2) throw bad('Give at least two things to choose from.'); return { type: t, opts, got: crypto.randomInt(opts.length) }; }
  if (t === 'xo' || t === 'four') return { type: t, b: Array(t === 'xo' ? 9 : 42).fill(0), p: [uid, other || null], turn: 0, win: null };
  throw bad('Unknown card.');
}
export function playCard(d, uid, name, v) { try { return core.playCard(d, uid, name, v); } catch (e) { if (e.card) throw bad(e.message); throw e; } }
