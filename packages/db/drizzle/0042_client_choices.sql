CREATE TABLE "choice_answers" (
	"id" text PRIMARY KEY NOT NULL,
	"link_id" text NOT NULL,
	"revision" integer NOT NULL,
	"picks" jsonb NOT NULL,
	"changes" jsonb NOT NULL,
	"total" jsonb NOT NULL,
	"name" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"ip" text DEFAULT '' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"answered_by_name" text DEFAULT '' NOT NULL,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "choice_links" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"proposal_id" text NOT NULL,
	"offer" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"created_by_name" text DEFAULT '' NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "choice_answers" ADD CONSTRAINT "choice_answers_link_id_choice_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."choice_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "choice_links" ADD CONSTRAINT "choice_links_proposal_id_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "choice_links" ADD CONSTRAINT "choice_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "choice_answers_link_idx" ON "choice_answers" USING btree ("link_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "choice_links_token_idx" ON "choice_links" USING btree ("token");--> statement-breakpoint
CREATE INDEX "choice_links_proposal_idx" ON "choice_links" USING btree ("proposal_id");