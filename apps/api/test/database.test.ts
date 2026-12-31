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
      left join pg_policies p on p.schemaname = 'public' and p.tablename = k.relname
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
});
