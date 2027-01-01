CREATE TABLE "survey_sends" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"style" text NOT NULL,
	"cells" jsonb NOT NULL,
	"total" integer NOT NULL,
	"released" integer NOT NULL,
	"wave_size" integer,
	"every_minutes" integer,
	"by_source" boolean DEFAULT false NOT NULL,
	"any_hour" boolean DEFAULT false NOT NULL,
	"member_points" integer NOT NULL,
	"status" text NOT NULL,
	"next_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"error" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "invitation_batches" ADD COLUMN "send_id" uuid;--> statement-breakpoint
ALTER TABLE "invitation_batches" ADD COLUMN "any_hour" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "survey_sends" ADD CONSTRAINT "survey_sends_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_sends" ADD CONSTRAINT "survey_sends_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "survey_sends_project" ON "survey_sends" USING btree ("tenant_id","project_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "survey_sends_one_open" ON "survey_sends" USING btree ("project_id") WHERE status in ('running', 'waiting');--> statement-breakpoint
ALTER TABLE "invitation_batches" ADD CONSTRAINT "invitation_batches_send_id_survey_sends_id_fk" FOREIGN KEY ("send_id") REFERENCES "public"."survey_sends"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_batches_send" ON "invitation_batches" USING btree ("send_id");