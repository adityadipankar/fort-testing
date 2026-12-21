CREATE TABLE "proposal_links" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"proposal_id" text NOT NULL,
	"created_by" text,
	"created_by_name" text DEFAULT '' NOT NULL,
	"revoked_at" timestamp with time zone,
	"accepted_name" text DEFAULT '' NOT NULL,
	"accepted_email" text DEFAULT '' NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_ip" text DEFAULT '' NOT NULL,
	"accepted_user_agent" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proposal_links" ADD CONSTRAINT "proposal_links_proposal_id_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_links" ADD CONSTRAINT "proposal_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "proposal_links_token_idx" ON "proposal_links" USING btree ("token");--> statement-breakpoint
CREATE INDEX "proposal_links_proposal_idx" ON "proposal_links" USING btree ("proposal_id");