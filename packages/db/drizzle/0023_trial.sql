ALTER TABLE "teams" ADD COLUMN "trial_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "trial_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
-- Teams that signed up before the trial existed and never subscribed get the
-- same 14 days of Pro, counted from this release.
UPDATE "teams" SET "trial_ends_at" = now() + interval '14 days'
WHERE "paddle_subscription_id" IS NULL;
