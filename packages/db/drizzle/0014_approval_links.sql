CREATE TABLE "approval_links" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"option_id" text NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"client_name" text DEFAULT '' NOT NULL,
	"client_email" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_by_name" text DEFAULT '' NOT NULL,
	"revoked_at" timestamp with time zone,
	"decision" text,
	"decided_name" text DEFAULT '' NOT NULL,
	"decided_email" text DEFAULT '' NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_ip" text DEFAULT '' NOT NULL,
	"decided_user_agent" text DEFAULT '' NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "approval_links" ADD CONSTRAINT "approval_links_option_id_room_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."room_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_links" ADD CONSTRAINT "approval_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "approval_links_token_idx" ON "approval_links" USING btree ("token");--> statement-breakpoint
CREATE INDEX "approval_links_option_idx" ON "approval_links" USING btree ("option_id");