-- Tenant isolation and value checks for what MADP was told about a project.
ALTER TABLE madp_project_states ADD CONSTRAINT madp_project_states_state_known CHECK (state IN ('open', 'hold', 'closed'));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON madp_project_states TO s360_app;--> statement-breakpoint
ALTER TABLE madp_project_states ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE madp_project_states FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON madp_project_states USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
