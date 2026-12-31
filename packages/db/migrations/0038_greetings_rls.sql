-- Tenant isolation for greetings: messages of a workspace, what each person has seen, and their own choices.
GRANT SELECT, INSERT, UPDATE ON greeting_messages TO s360_app;--> statement-breakpoint
ALTER TABLE greeting_messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE greeting_messages FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON greeting_messages USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON greetings_seen TO s360_app;--> statement-breakpoint
ALTER TABLE greetings_seen ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE greetings_seen FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON greetings_seen USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON greeting_prefs TO s360_app;--> statement-breakpoint
ALTER TABLE greeting_prefs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE greeting_prefs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON greeting_prefs USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
