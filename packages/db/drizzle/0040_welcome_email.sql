ALTER TABLE "users" ADD COLUMN "welcome_sent_at" timestamp with time zone;--> statement-breakpoint
-- The welcome email is for new sign-ups: nobody who already has an account gets one.
UPDATE "users" SET "welcome_sent_at" = now();
