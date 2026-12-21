ALTER TABLE "invites" ADD COLUMN "seat" text DEFAULT 'editor' NOT NULL;--> statement-breakpoint
ALTER TABLE "team_members" ADD COLUMN "seat" text DEFAULT 'editor' NOT NULL;--> statement-breakpoint
ALTER TABLE "team_members" ADD COLUMN "seat_requested_at" timestamp with time zone;