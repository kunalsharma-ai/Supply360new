-- Tenant isolation for the enquiries of the public website. They hold names and addresses, so they can be deleted.
GRANT SELECT, INSERT, UPDATE, DELETE ON site_enquiries TO s360_app;--> statement-breakpoint
ALTER TABLE site_enquiries ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE site_enquiries FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON site_enquiries USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));
