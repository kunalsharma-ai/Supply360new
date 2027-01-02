import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness, type Harness } from './harness.js';

/** What the database has to look like for lists to stay quick and tenants to stay apart as the tables grow. */
describe('database', () => {
  let h: Harness;
  let c: pg.Client;
  beforeAll(async () => {
    h = await startHarness();
    c = new pg.Client({ connectionString: h.adminUrl });
    await c.connect();
  });
  afterAll(async () => {
    await c.end();
    await h.close();
  });

  it('newest-first indexes are in the order the lists ask for', async () => {
    // `order by x desc` puts nulls first; an index with nulls last is never used for it, and nothing says so.
    const { rows } = await c.query(
      "select indexname from pg_indexes where schemaname = 'public' and indexdef like '%NULLS LAST%'",
    );
    expect(rows).toEqual([]);
  });

  it('every tenant table is isolated, reads its tenant once per query, and is forced on the owner too', async () => {
    const { rows } = await c.query<{
      t: string;
      qual: string | null;
      chk: string | null;
      on: boolean;
      forced: boolean;
    }>(`
      select k.relname as t, p.qual, p.with_check as chk, k.relrowsecurity as on, k.relforcerowsecurity as forced
      from pg_class k
      join pg_namespace n on n.oid = k.relnamespace and n.nspname = 'public'
      join pg_attribute a on a.attrelid = k.oid and a.attname = 'tenant_id' and not a.attisdropped
      left join pg_policies p on p.schemaname = 'public' and p.tablename = k.relname and p.policyname = 'tenant_isolation'
      where k.relkind = 'r'`);
    expect(rows.length).toBeGreaterThan(45);
    for (const r of rows)
      expect(r, r.t).toMatchObject({
        on: true,
        forced: true,
        qual: expect.stringMatching(/^\(tenant_id = \( ?SELECT app_tenant_id\(\)/),
        chk: expect.stringMatching(/^\(tenant_id = \( ?SELECT app_tenant_id\(\)/),
      });
  });

  it('only the Console reaches past a tenant, and it has no way to projects, audiences or secrets', async () => {
    const { rows } = await c.query(`
      select tablename as t, policyname as name, permissive, roles::text from pg_policies
      where schemaname = 'public' and policyname <> 'tenant_isolation' and roles::text <> '{s360_console}' order by 2`);
    expect(rows).toEqual([
      { t: 'platform_ticket_messages', name: 'no_team_notes', permissive: 'RESTRICTIVE', roles: '{s360_app}' },
      { t: 'console_settings', name: 'support_contact', permissive: 'PERMISSIVE', roles: '{s360_app}' },
    ]);
    const con = new pg.Client({ connectionString: h.consoleUrl });
    await con.connect();
    for (const q of [
      'select 1 from projects',
      'select password_hash from users',
      'select totp_secret from users',
      'select token_hash from password_resets',
      'select 1 from audit_logs',
      'select 1 from alert_settings',
      'delete from tenants',
      'update users set roles = roles',
      'update console_audit set action = action',
      'delete from console_audit',
    ])
      await expect(con.query(q), q).rejects.toThrow(/permission denied/);
    await con.end();
    const app = new pg.Client({ connectionString: h.appUrl });
    await app.connect();
    for (const t of ['console_admins', 'console_sessions', 'console_audit', 'console_mails', 'master_commands'])
      await expect(app.query(`select 1 from ${t}`), t).rejects.toThrow(/permission denied/);
    await expect(app.query('update subscriptions set user_limit = null')).rejects.toThrow(/permission denied/);
    await app.end();
  });
});
