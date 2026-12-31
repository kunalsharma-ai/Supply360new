DROP INDEX "access_requests_status";--> statement-breakpoint
DROP INDEX "alert_deliveries_tenant_at";--> statement-breakpoint
DROP INDEX "audience_selections_project";--> statement-breakpoint
DROP INDEX "audit_tenant_at";--> statement-breakpoint
DROP INDEX "autopilot_actions_project";--> statement-breakpoint
DROP INDEX "copilot_user";--> statement-breakpoint
DROP INDEX "delivery_predictions_project";--> statement-breakpoint
DROP INDEX "greetings_seen_user";--> statement-breakpoint
DROP INDEX "inbound_events_recent";--> statement-breakpoint
DROP INDEX "invitation_batches_project";--> statement-breakpoint
DROP INDEX "invitations_participated";--> statement-breakpoint
DROP INDEX "notifications_user";--> statement-breakpoint
DROP INDEX "participation_events_project";--> statement-breakpoint
DROP INDEX "password_resets_user";--> statement-breakpoint
DROP INDEX "projects_tenant_updated";--> statement-breakpoint
DROP INDEX "quality_flags_open";--> statement-breakpoint
DROP INDEX "reconciliation_runs_project";--> statement-breakpoint
DROP INDEX "redirect_hits_project";--> statement-breakpoint
DROP INDEX "report_exports_tenant";--> statement-breakpoint
DROP INDEX "reservations_project";--> statement-breakpoint
DROP INDEX "router_events_recent";--> statement-breakpoint
DROP INDEX "support_requests_updated";--> statement-breakpoint
DROP INDEX "survey_questions_status";--> statement-breakpoint
CREATE INDEX "audience_selections_recent" ON "audience_selections" USING btree ("tenant_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "audit_project_news" ON "audit_logs" USING btree ("tenant_id","at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE action in ('project.imported', 'project.version_created', 'project.lifecycle_changed', 'project.entry_link_approved', 'invitations.batch_created');--> statement-breakpoint
CREATE INDEX "invitation_batches_recent" ON "invitation_batches" USING btree ("tenant_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "invitations_last_active" ON "invitations" USING btree ("tenant_id",(coalesce(outcome_at, started_at, clicked_at)) desc,"id" DESC NULLS FIRST) WHERE clicked_at is not null;--> statement-breakpoint
CREATE INDEX "invitations_cell_outcome" ON "invitations" USING btree ("cell_id","outcome");--> statement-breakpoint
CREATE INDEX "invitations_sent" ON "invitations" USING btree ("tenant_id","sent_at");--> statement-breakpoint
CREATE INDEX "invitations_started" ON "invitations" USING btree ("tenant_id","started_at") WHERE started_at is not null;--> statement-breakpoint
CREATE INDEX "notifications_recent" ON "notifications" USING btree ("tenant_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "quality_flags_recent" ON "quality_flags" USING btree ("tenant_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reconciliation_runs_recent" ON "reconciliation_runs" USING btree ("tenant_id","started_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reminder_jobs_recent" ON "reminder_jobs" USING btree ("tenant_id","due_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reminder_jobs_project" ON "reminder_jobs" USING btree ("tenant_id","project_id","status");--> statement-breakpoint
CREATE INDEX "reward_events_recent" ON "reward_events" USING btree ("tenant_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reward_events_project" ON "reward_events" USING btree ("tenant_id","project_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "access_requests_status" ON "access_requests" USING btree ("tenant_id","status","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "alert_deliveries_tenant_at" ON "alert_deliveries" USING btree ("tenant_id","at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "audience_selections_project" ON "audience_selections" USING btree ("tenant_id","project_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "audit_tenant_at" ON "audit_logs" USING btree ("tenant_id","at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "autopilot_actions_project" ON "autopilot_actions" USING btree ("tenant_id","project_id","at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "copilot_user" ON "copilot_interactions" USING btree ("tenant_id","user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "delivery_predictions_project" ON "delivery_predictions" USING btree ("tenant_id","project_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "greetings_seen_user" ON "greetings_seen" USING btree ("tenant_id","user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "inbound_events_recent" ON "inbound_events" USING btree ("tenant_id","received_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "invitation_batches_project" ON "invitation_batches" USING btree ("tenant_id","project_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "invitations_participated" ON "invitations" USING btree ("tenant_id","outcome_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "notifications_user" ON "notifications" USING btree ("tenant_id","user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "participation_events_project" ON "participation_events" USING btree ("tenant_id","project_id","received_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "password_resets_user" ON "password_resets" USING btree ("tenant_id","user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "projects_tenant_updated" ON "projects" USING btree ("tenant_id","updated_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "quality_flags_open" ON "quality_flags" USING btree ("tenant_id","status","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reconciliation_runs_project" ON "reconciliation_runs" USING btree ("tenant_id","project_id","started_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "redirect_hits_project" ON "redirect_hits" USING btree ("tenant_id","project_id","received_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "report_exports_tenant" ON "report_exports" USING btree ("tenant_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reservations_project" ON "reservations" USING btree ("tenant_id","project_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "router_events_recent" ON "router_events" USING btree ("tenant_id","at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "support_requests_updated" ON "support_requests" USING btree ("tenant_id","updated_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "survey_questions_status" ON "survey_questions" USING btree ("tenant_id","status","asked_at" DESC NULLS FIRST);