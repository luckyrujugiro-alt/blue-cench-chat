// PostgreSQL access. DATABASE_URL set: a real PostgreSQL server. Not set: PGlite, the same PostgreSQL
// engine running inside this process and saving to DATA_DIR/db, so nothing has to be installed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let raw, runTx, close;
export let dbKind = '';

export async function openDb(dataDir) {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    pg.types.setTypeParser(20, Number); // bigint
    // Hosted databases add settings this driver does not know, and their connection pooler refuses start-up options.
    const u = new URL(process.env.DATABASE_URL), hosted = /\.neon\.tech$/.test(u.hostname), mode = u.searchParams.get('sslmode') || '';
    for (const k of ['sslmode', 'channel_binding']) u.searchParams.delete(k);
    const ssl = hosted || /^(require|verify)/.test(mode) ? { ssl: { rejectUnauthorized: hosted || mode !== 'require' } } : {};
    const pool = new pg.Pool({ connectionString: u.href, max: Number(process.env.DB_POOL || 10), ...(hosted || /pooler/.test(u.hostname) ? {} : { options: '-c jit=off' }), ...ssl });
    pool.on('error', (e) => console.error('database connection:', e.message));
    raw = (s, p) => pool.query(s, p);
    runTx = async (fn) => {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const r = await fn(wrap((s, p) => c.query(s, p)));
        await c.query('commit');
        return r;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    };
    close = () => pool.end();
    dbKind = 'PostgreSQL server';
  } else {
    const [{ PGlite }, { pg_trgm }] = await Promise.all([import('@electric-sql/pglite'), import('@electric-sql/pglite/contrib/pg_trgm')]);
    const dir = path.join(dataDir, 'db');
    fs.mkdirSync(dir, { recursive: true });
    const lite = await PGlite.create({ dataDir: dir, extensions: { pg_trgm }, parsers: { 20: Number } });
    raw = (s, p) => (p === undefined ? lite.exec(s) : lite.query(s, p));
    runTx = (fn) => lite.transaction((t) => fn(wrap((s, p) => t.query(s, p))));
    close = () => lite.close();
    dbKind = 'built-in PostgreSQL (PGlite)';
  }
  await migrate();
}
function wrap(run) {
  const q = async (s, p = []) => (await run(s, p)).rows;
  return { q, one: async (s, p) => (await q(s, p))[0] || null };
}
export const q = async (s, p = []) => (await raw(s, p)).rows;
export const one = async (s, p) => (await q(s, p))[0] || null;
export const tx = (fn) => runTx(fn);
export const closeDb = () => close && close();

async function migrate() {
  await q('create table if not exists migrations (name text primary key, at bigint not null)');
  const done = new Set((await q('select name from migrations')).map((r) => r.name));
  const dir = path.join(HERE, '../migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await raw('begin;\n' + fs.readFileSync(path.join(dir, f), 'utf8') + `\ninsert into migrations values ('${f}', ${Date.now()});\ncommit;`);
    console.log('  migration applied:', f);
  }
}
export async function setting(k, make) {
  const r = await one('select v from settings where k = $1', [k]);
  if (r) return r.v;
  if (!make) return null;
  const v = await make();
  await q('insert into settings values ($1, $2) on conflict (k) do nothing', [k, JSON.stringify(v)]);
  return (await one('select v from settings where k = $1', [k])).v;
}
export const setSetting = (k, v) => q('insert into settings values ($1, $2) on conflict (k) do update set v = excluded.v', [k, JSON.stringify(v)]);
