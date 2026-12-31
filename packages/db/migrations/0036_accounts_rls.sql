-- Tenant isolation for account requests, password links and support requests.
GRANT SELECT, INSERT, UPDATE ON access_requests TO s360_app;--> statement-breakpoint
ALTER TABLE access_requests ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE access_requests FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON access_requests USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON password_resets TO s360_app;--> statement-breakpoint
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE password_resets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON password_resets USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON support_requests TO s360_app;--> statement-breakpoint
ALTER TABLE support_requests ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE support_requests FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON support_requests USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON support_messages TO s360_app;--> statement-breakpoint
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE support_messages FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON support_messages USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
