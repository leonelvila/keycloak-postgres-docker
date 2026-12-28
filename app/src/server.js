import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
// pg reads PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD by itself.
const db = new pg.Pool();
db.on('error', (error) => console.error('Database connection lost:', error.message));
await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));

const port = Number(process.env.PORT || 3000);
const server = createApp({ config, db }).listen(port, () => {
  console.log(`Family finances is running at ${config.appUrl}`);
});

process.on('SIGTERM', () => server.close(() => db.end()));
