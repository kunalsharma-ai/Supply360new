-- Tenant isolation for sends. The policy asks for the tenant once per query, like the others since 0040.
GRANT SELECT, INSERT, UPDATE ON survey_sends TO s360_app;--> statement-breakpoint
ALTER TABLE survey_sends ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE survey_sends FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON survey_sends USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));
