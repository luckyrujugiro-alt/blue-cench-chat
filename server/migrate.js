import { openDb, closeDb, dbKind } from './db.js';
await openDb(process.env.DATA_DIR || './data');
console.log('Database is up to date:', dbKind);
await closeDb();
