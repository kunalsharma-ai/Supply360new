-- Tenant isolation and value checks for MADP delivery reports and Autopilot.
ALTER TABLE execution_policies ADD CONSTRAINT execution_policies_delivery_channel_known CHECK (delivery_channel IN ('email', 'sms'));--> statement-breakpoint
ALTER TABLE delivery_events ADD CONSTRAINT delivery_events_status_known CHECK (status IN ('sent', 'delivered', 'opened', 'bounced', 'complained', 'failed', 'dropped'));--> statement-breakpoint
ALTER TABLE autopilot_settings ADD CONSTRAINT autopilot_settings_pace_known CHECK (pace IN ('even', 'front_loaded'));--> statement-breakpoint
GRANT SELECT, INSERT ON delivery_events TO s360_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON madp_callback_nonces TO s360_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON autopilot_settings TO s360_app;--> statement-breakpoint
GRANT SELECT, INSERT ON autopilot_actions TO s360_app;--> statement-breakpoint
ALTER TABLE delivery_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE delivery_events FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON delivery_events USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
ALTER TABLE madp_callback_nonces ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE madp_callback_nonces FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON madp_callback_nonces USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
ALTER TABLE autopilot_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE autopilot_settings FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON autopilot_settings USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());--> statement-breakpoint
ALTER TABLE autopilot_actions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE autopilot_actions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON autopilot_actions USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
