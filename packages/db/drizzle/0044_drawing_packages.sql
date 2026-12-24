CREATE TABLE "drawing_package_issues" (
	"id" text PRIMARY KEY NOT NULL,
	"package_id" text NOT NULL,
	"rev" text NOT NULL,
	"date" text NOT NULL,
	"purpose" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"by" text DEFAULT '' NOT NULL,
	"content" jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drawing_packages" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"doc" jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "drawing_package_issues" ADD CONSTRAINT "drawing_package_issues_package_id_drawing_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."drawing_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawing_package_issues" ADD CONSTRAINT "drawing_package_issues_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawing_packages" ADD CONSTRAINT "drawing_packages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawing_packages" ADD CONSTRAINT "drawing_packages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "drawing_package_issues_rev_idx" ON "drawing_package_issues" USING btree ("package_id","rev");--> statement-breakpoint
CREATE INDEX "drawing_packages_project_idx" ON "drawing_packages" USING btree ("project_id");