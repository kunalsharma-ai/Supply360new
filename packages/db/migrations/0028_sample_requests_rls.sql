-- Tenant isolation for SampTrek Marketplace sample requests and attribute matches.
GRANT SELECT, INSERT, UPDATE, DELETE ON sample_requests TO s360_app;--> statement-breakpoint
ALTER TABLE sample_requests ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE sample_requests FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON sample_requests USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON attribute_matches TO s360_app;--> statement-breakpoint
ALTER TABLE attribute_matches ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE attribute_matches FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON attribute_matches USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
