CREATE TABLE "billing_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"team_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "plan" text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "billing_status" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "billing_interval" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "seats" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "paddle_customer_id" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "paddle_subscription_id" text;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "current_period_end" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "cancel_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "billing_updated_at" timestamp with time zone;