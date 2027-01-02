import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { createDb, createPool } from './client.js';

const url = process.env.DATABASE_ADMIN_URL;
if (!url) throw new Error('DATABASE_ADMIN_URL is required to run migrations');
const pool = createPool(url, 1);
await migrate(createDb(pool), { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });

// Optional: provision the login roles, so a container stack needs no manual psql step. The API's role gets the s360_app
// privileges (row-level security applies), the Console's gets s360_console; passwords are kept in step with the environment.
for (const [login, group, loginPassword] of [
  ['s360_api', 's360_app', process.env.S360_API_DB_PASSWORD],
  ['s360_console_api', 's360_console', process.env.S360_CONSOLE_DB_PASSWORD],
] as const) {
  if (!loginPassword) continue;
  const client = await pool.connect();
  try {
    const exists = await client.query('select 1 from pg_roles where rolname = $1', [login]);
    const verb = exists.rowCount ? 'alter' : 'create';
    await client.query(`${verb} role ${login} login password ${client.escapeLiteral(loginPassword)}`);
    await client.query(`grant ${group} to ${login}`);
    console.log(`login role ${login} ${verb === 'create' ? 'created' : 'updated'}`);
  } finally {
    client.release();
  }
}
await pool.end();
console.log('migrations applied');
