ALTER TABLE "users" ADD COLUMN "onboarding" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
-- People who signed up before onboarding existed are not asked.
UPDATE "users" SET "onboarded_at" = "created_at";