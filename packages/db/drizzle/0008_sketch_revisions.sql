CREATE TABLE "sketch_revisions" (
	"room_id" text NOT NULL,
	"rev" integer NOT NULL,
	"survey" jsonb NOT NULL,
	"submitted_by" text DEFAULT '' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sketch_revisions_room_id_rev_pk" PRIMARY KEY("room_id","rev")
);
--> statement-breakpoint
ALTER TABLE "room_options" ADD COLUMN "based_on_rev" integer;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "sketch_rev" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sketch_revisions" ADD CONSTRAINT "sketch_revisions_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Rooms already submitted get their current sketch as v1, and their flowmaps count as based on it.
INSERT INTO "sketch_revisions" ("room_id", "rev", "survey", "submitted_by", "submitted_at")
  SELECT "id", 1, "survey", "surveyed_by", COALESCE("survey_submitted_at", "updated_at") FROM "rooms" WHERE "survey_status" = 'submitted';--> statement-breakpoint
UPDATE "rooms" SET "sketch_rev" = 1 WHERE "survey_status" = 'submitted';--> statement-breakpoint
UPDATE "room_options" SET "based_on_rev" = 1 WHERE "room_id" IN (SELECT "id" FROM "rooms" WHERE "survey_status" = 'submitted');
