CREATE TABLE "proposal_acceptances" (
	"id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"link_id" text,
	"name" text NOT NULL,
	"initials" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"signature" text DEFAULT '' NOT NULL,
	"terms" text DEFAULT '' NOT NULL,
	"valid_until" text DEFAULT '' NOT NULL,
	"ip" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"html_hash" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proposal_acceptances" ADD CONSTRAINT "proposal_acceptances_proposal_id_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_acceptances" ADD CONSTRAINT "proposal_acceptances_link_id_proposal_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."proposal_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proposal_acceptances_proposal_idx" ON "proposal_acceptances" USING btree ("proposal_id","accepted_at");