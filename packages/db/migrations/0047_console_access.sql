-- The Console (docs/console.md) works above all workspaces, so it gets a database role of its own, s360_console, and
-- s360_app stays as narrow as it was. s360_console reaches only the tables and columns named here: no projects,
-- invitations, audiences, connections, password hashes or authenticator secrets.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 's360_console') THEN
    CREATE ROLE s360_console NOLOGIN;
  END IF;
END $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO s360_console;--> statement-breakpoint

-- What the Console may do with the tables of the workspaces.
GRANT SELECT ON tenants TO s360_console;--> statement-breakpoint
GRANT INSERT (slug, name), UPDATE (name, status) ON tenants TO s360_console;--> statement-breakpoint
GRANT SELECT (id, tenant_id, email, name, roles, status, mfa_enabled, last_sign_in_at, created_at) ON users TO s360_console;--> statement-breakpoint
GRANT INSERT (tenant_id, email, name, roles, password_hash) ON users TO s360_console;--> statement-breakpoint
GRANT UPDATE (status, failed_sign_ins, locked_until) ON users TO s360_console;--> statement-breakpoint
GRANT SELECT (id, tenant_id, user_id, revoked_at), UPDATE (revoked_at) ON sessions TO s360_console;--> statement-breakpoint
GRANT INSERT ON password_resets, notifications, audit_logs TO s360_console;--> statement-breakpoint
GRANT SELECT, UPDATE (status) ON site_enquiries TO s360_console;--> statement-breakpoint
CREATE POLICY console_access ON users TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY console_access ON sessions TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY console_access ON password_resets TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY console_access ON notifications TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY console_access ON audit_logs TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY console_access ON site_enquiries TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint

-- The Console's own tables. The app's role gets nothing on console_admins, console_sessions, console_audit,
-- console_mails, master_commands and master_request_ids.
GRANT SELECT, INSERT, UPDATE ON plans, console_admins, console_sessions, console_settings, console_mails TO s360_console;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON platform_features_off, master_request_ids TO s360_console;--> statement-breakpoint
GRANT SELECT, INSERT ON console_audit, master_commands TO s360_console;--> statement-breakpoint

-- Subscriptions and tickets belong to a workspace. The app reads its own subscription and can never change it.
GRANT SELECT, INSERT, UPDATE ON subscriptions, platform_tickets TO s360_console;--> statement-breakpoint
GRANT SELECT, INSERT ON platform_ticket_messages TO s360_console;--> statement-breakpoint
GRANT SELECT ON subscriptions, platform_features_off TO s360_app;--> statement-breakpoint
GRANT SELECT (id, user_limit, features) ON plans TO s360_app;--> statement-breakpoint
GRANT SELECT (id, tenant_id, number, user_id, category, subject, status, created_at, updated_at) ON platform_tickets TO s360_app;--> statement-breakpoint
GRANT INSERT (tenant_id, user_id, category, subject), UPDATE (status, resolved_at, updated_at) ON platform_tickets TO s360_app;--> statement-breakpoint
GRANT SELECT, INSERT ON platform_ticket_messages TO s360_app;--> statement-breakpoint
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON subscriptions USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));--> statement-breakpoint
CREATE POLICY console_access ON subscriptions TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE platform_tickets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE platform_tickets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON platform_tickets USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));--> statement-breakpoint
CREATE POLICY console_access ON platform_tickets TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE platform_ticket_messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE platform_ticket_messages FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON platform_ticket_messages USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));--> statement-breakpoint
CREATE POLICY console_access ON platform_ticket_messages TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
-- On top of the isolation: a workspace never reads a note between Console admins, and never writes as the team.
CREATE POLICY no_team_notes ON platform_ticket_messages AS RESTRICTIVE TO s360_app
  USING (NOT internal) WITH CHECK (NOT internal AND NOT from_team AND admin_id IS NULL);--> statement-breakpoint

-- Of the Console's settings the app reads one: whether tickets are open, and the contact shown beside them.
GRANT SELECT (key, value) ON console_settings TO s360_app;--> statement-breakpoint
ALTER TABLE console_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY console_access ON console_settings TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY app_reads ON console_settings FOR SELECT TO s360_app USING (key IN ('support', 'subscriptions'));--> statement-breakpoint

ALTER TABLE plans ADD CONSTRAINT plans_status_known CHECK (status IN ('active', 'archived'));--> statement-breakpoint
ALTER TABLE console_admins ADD CONSTRAINT console_admins_role_known CHECK (role IN ('owner', 'admin', 'support', 'viewer'));--> statement-breakpoint
ALTER TABLE console_admins ADD CONSTRAINT console_admins_status_known CHECK (status IN ('active', 'disabled'));
