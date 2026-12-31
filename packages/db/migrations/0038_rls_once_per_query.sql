-- The same tenant isolation as before, looked up once per query. Written as a plain call, Postgres reads the setting
-- again for every row it looks at; as a sub-select it reads it once and compares. Counting a project's 60,000
-- invitations takes a bit over half the time.
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT schemaname, tablename FROM pg_policies WHERE policyname = 'tenant_isolation' LOOP
    EXECUTE format(
      'ALTER POLICY tenant_isolation ON %I.%I USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()))',
      p.schemaname, p.tablename);
  END LOOP;
END $$;
