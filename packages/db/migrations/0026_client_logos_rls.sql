-- Tenant isolation for client logos copied from SampTrek.
GRANT SELECT, INSERT, UPDATE, DELETE ON client_logos TO s360_app;--> statement-breakpoint
ALTER TABLE client_logos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE client_logos FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON client_logos USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
