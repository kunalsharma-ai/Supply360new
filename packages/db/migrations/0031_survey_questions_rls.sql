-- Tenant isolation for members' survey questions from MADP.
GRANT SELECT, INSERT, UPDATE, DELETE ON survey_questions TO s360_app;--> statement-breakpoint
ALTER TABLE survey_questions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE survey_questions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON survey_questions USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
