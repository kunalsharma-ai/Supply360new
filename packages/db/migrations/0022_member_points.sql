ALTER TABLE "execution_policies" ADD COLUMN "member_title" text;--> statement-breakpoint
ALTER TABLE "execution_policies" ADD COLUMN "member_points" integer;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "member_points" integer;--> statement-breakpoint
ALTER TABLE "reward_events" ADD COLUMN "decision" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "reward_events" ADD COLUMN "points" integer;--> statement-breakpoint
ALTER TABLE "reward_events" ADD COLUMN "next_attempt_at" timestamp with time zone;