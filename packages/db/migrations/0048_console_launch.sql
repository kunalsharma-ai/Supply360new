ALTER TABLE "console_sessions" ADD COLUMN "launch_hash" text;--> statement-breakpoint
ALTER TABLE "console_sessions" ADD COLUMN "launched_by" text;--> statement-breakpoint
ALTER TABLE "console_sessions" ADD CONSTRAINT "console_sessions_launch_hash_unique" UNIQUE("launch_hash");