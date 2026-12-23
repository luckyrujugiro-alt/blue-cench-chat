// Puts a backup on an empty server: node server/restore.js my.bcbackup   (the password is asked, or read from BACKUP_PASSWORD)
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { openDb, closeDb } from './db.js';
import { restore } from './backup.js';
const DATA = path.resolve(process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')), f = process.argv[2];
if (!f) { console.error('Which file? For example: node server/restore.js my.bcbackup'); process.exit(1); }
let pw = process.env.BACKUP_PASSWORD; if (!pw) { const r = readline.createInterface({ input: process.stdin, output: process.stdout }); pw = await r.question('Password of the founder account when the backup was made: '); r.close(); }
await openDb(DATA);
try { const r = await restore(f, pw, DATA, (s) => console.log(s)); console.log(`Done. ${r.records} records and ${r.files} files are on this server.`); } catch (e) { console.error(e.message); process.exitCode = 1; }
await closeDb();
