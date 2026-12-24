CREATE TABLE "library_updates" (
	"option_id" text NOT NULL,
	"product_id" text NOT NULL,
	"item_id" text NOT NULL,
	"before" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_updates_option_id_product_id_pk" PRIMARY KEY("option_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "library_updates" ADD CONSTRAINT "library_updates_option_id_room_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."room_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_updates" ADD CONSTRAINT "library_updates_item_id_library_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."library_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_updates_item_idx" ON "library_updates" USING btree ("item_id");