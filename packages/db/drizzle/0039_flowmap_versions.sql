CREATE TABLE "flowmap_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"option_id" text NOT NULL,
	"version" integer NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"reason" text DEFAULT 'auto' NOT NULL,
	"design" jsonb NOT NULL,
	"based_on_rev" integer,
	"edited_by" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "room_options" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "room_options" ADD COLUMN "edited_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "flowmap_versions" ADD CONSTRAINT "flowmap_versions_option_id_room_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."room_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "flowmap_versions_option_idx" ON "flowmap_versions" USING btree ("option_id","at");--> statement-breakpoint
-- Designs already sent to clients are the older versions we have: start each history with them.
INSERT INTO "flowmap_versions" ("id", "option_id", "version", "reason", "design", "based_on_rev", "at", "created_at")
SELECT DISTINCT ON (l."option_id", l."version") 'ver_' || substr(md5(l."id"), 1, 16), l."option_id", l."version", 'sent', l."snapshot" #> '{flowmap,design}', o."based_on_rev", l."created_at", l."created_at"
FROM "approval_links" l JOIN "room_options" o ON o."id" = l."option_id"
WHERE l."snapshot" #> '{flowmap,design}' IS NOT NULL
ORDER BY l."option_id", l."version", l."created_at";
