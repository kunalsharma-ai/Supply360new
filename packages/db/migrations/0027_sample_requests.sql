CREATE TABLE "attribute_matches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"panel" text NOT NULL,
	"source_key" text NOT NULL,
	"madp_key" text NOT NULL,
	"values" jsonb NOT NULL,
	"matched_by" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sample_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"code" text NOT NULL,
	"source_project_code" text NOT NULL,
	"project_id" uuid,
	"source_status" text NOT NULL,
	"launch_type" text NOT NULL,
	"audience" jsonb NOT NULL,
	"attributes" jsonb NOT NULL,
	"markets" jsonb NOT NULL,
	"plan" jsonb NOT NULL,
	"released" integer DEFAULT 0 NOT NULL,
	"applied" integer DEFAULT 0 NOT NULL,
	"applied_completes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"applied_by" text,
	"applied_at" timestamp with time zone,
	"blocked" text,
	"content_hash" text NOT NULL,
	"source_updated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attribute_matches" ADD CONSTRAINT "attribute_matches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_requests" ADD CONSTRAINT "sample_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_requests" ADD CONSTRAINT "sample_requests_connection_id_source_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."source_connections"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_requests" ADD CONSTRAINT "sample_requests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attribute_matches_key" ON "attribute_matches" USING btree ("tenant_id","panel","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "sample_requests_code" ON "sample_requests" USING btree ("tenant_id","connection_id","code");--> statement-breakpoint
CREATE INDEX "sample_requests_project" ON "sample_requests" USING btree ("project_id");