CREATE TABLE "bom_sheets" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"doc" jsonb NOT NULL,
	"source_option_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bom_sheets" ADD CONSTRAINT "bom_sheets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_sheets" ADD CONSTRAINT "bom_sheets_source_option_id_room_options_id_fk" FOREIGN KEY ("source_option_id") REFERENCES "public"."room_options"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_sheets" ADD CONSTRAINT "bom_sheets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bom_sheets_project_idx" ON "bom_sheets" USING btree ("project_id");