ALTER TABLE "execution_policies" ADD COLUMN "drip_size" integer;--> statement-breakpoint
ALTER TABLE "execution_policies" ADD COLUMN "drip_every_minutes" integer;--> statement-breakpoint
ALTER TABLE "execution_policies" ADD COLUMN "quiet_hours_by" text DEFAULT 'project' NOT NULL;--> statement-breakpoint
ALTER TABLE "execution_policies" ADD COLUMN "market_timezones" jsonb DEFAULT '{}'::jsonb NOT NULL;