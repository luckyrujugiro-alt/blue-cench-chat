// Remembers what went wrong, so the founder sees it on the dashboard. The same problem is counted, not repeated.
import { q } from './db.js';
import { sha } from './util.js';
export async function problem(side, message, detail = '') {
  const m = String(message || 'Unknown').slice(0, 300), d = String(detail).slice(0, 2000), t = Date.now();
  await q(`insert into problems values ($1,$2,$3,$4,1,$5,$5) on conflict (id) do update set n = problems.n + 1, last = $5, detail = $4`, [sha(side + m).slice(0, 24), side, m, d, t]).catch(() => {});
}
