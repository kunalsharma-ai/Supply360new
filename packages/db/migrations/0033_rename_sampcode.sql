-- SampCloud is called SampCode everywhere. Existing connections, projects and outcomes keep working.
ALTER TYPE "public"."source_kind" RENAME VALUE 'sampcloud' TO 'sampcode';--> statement-breakpoint
UPDATE "source_connections" SET "name" = 'SampCode' WHERE "name" = 'SampCloud';--> statement-breakpoint
UPDATE "participation_events" SET "source" = replace("source", 'sampcloud_', 'sampcode_') WHERE "source" LIKE 'sampcloud\_%';
