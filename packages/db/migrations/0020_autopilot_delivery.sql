CREATE TABLE "autopilot_actions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"summary" text NOT NULL,
	"details" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "autopilot_settings" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"pace" text DEFAULT 'even' NOT NULL,
	"max_wave_size" integer DEFAULT 500 NOT NULL,
	"exclude_quality_fail_percent" integer DEFAULT 50 NOT NULL,
	"auto_reinvite" boolean DEFAULT true NOT NULL,
	"reinvite_after_hours" integer DEFAULT 48 NOT NULL,
	"behind_alert_percent" integer DEFAULT 15 NOT NULL,
	"pause_quality_percent" integer DEFAULT 20 NOT NULL,
	"paused_at" timestamp with time zone,
	"paused_reason" text,
	"last_run_at" timestamp with time zone,
	"last_behind_alert_at" timestamp with time zone,
	"last_plan" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "delivery_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"event_id" text NOT NULL,
	"invitation_id" uuid,
	"madp_invitation_id" text NOT NULL,
	"message_id" text,
	"kind" text NOT NULL,
	"channel" text NOT NULL,
	"status" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "madp_callback_nonces" (
	"tenant_id" uuid NOT NULL,
	"nonce" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "execution_policies" ADD COLUMN "delivery_channel" text DEFAULT 'email' NOT NULL;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "delivery_status" text;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "bounced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "autopilot_actions" ADD CONSTRAINT "autopilot_actions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autopilot_actions" ADD CONSTRAINT "autopilot_actions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autopilot_settings" ADD CONSTRAINT "autopilot_settings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autopilot_settings" ADD CONSTRAINT "autopilot_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_connection_id_audience_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."audience_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "madp_callback_nonces" ADD CONSTRAINT "madp_callback_nonces_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "autopilot_actions_project" ON "autopilot_actions" USING btree ("tenant_id","project_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_events_once" ON "delivery_events" USING btree ("tenant_id","connection_id","event_id");--> statement-breakpoint
CREATE INDEX "delivery_events_invitation" ON "delivery_events" USING btree ("invitation_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "madp_callback_nonces_once" ON "madp_callback_nonces" USING btree ("tenant_id","nonce");--> statement-breakpoint
CREATE INDEX "invitations_ref_history" ON "invitations" USING btree ("tenant_id","ref");--> statement-breakpoint
CREATE INDEX "invitations_madp_id" ON "invitations" USING btree ("tenant_id","madp_invitation_id");