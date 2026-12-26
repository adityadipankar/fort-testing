CREATE TABLE "guest_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"guest_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guest_sign_ins" (
	"id" text PRIMARY KEY NOT NULL,
	"package_id" text NOT NULL,
	"email" text NOT NULL,
	"kind" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "package_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"package_id" text NOT NULL,
	"parent_id" text,
	"author_id" text NOT NULL,
	"author_name" text NOT NULL,
	"text" text NOT NULL,
	"mentions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"spot" jsonb,
	"edited_at" timestamp with time zone,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "package_guests" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "package_guests_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "package_shares" (
	"id" text PRIMARY KEY NOT NULL,
	"package_id" text NOT NULL,
	"email" text NOT NULL,
	"invited_by" text,
	"last_opened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "drawing_package_issues" ALTER COLUMN "purpose" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "drawing_package_issues" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "package_id" text;--> statement-breakpoint
ALTER TABLE "guest_sessions" ADD CONSTRAINT "guest_sessions_guest_id_package_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."package_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_sign_ins" ADD CONSTRAINT "guest_sign_ins_package_id_drawing_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."drawing_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_comments" ADD CONSTRAINT "package_comments_package_id_drawing_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."drawing_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_comments" ADD CONSTRAINT "package_comments_parent_id_package_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."package_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_shares" ADD CONSTRAINT "package_shares_package_id_drawing_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."drawing_packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_shares" ADD CONSTRAINT "package_shares_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guest_sessions_guest_idx" ON "guest_sessions" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "guest_sign_ins_email_idx" ON "guest_sign_ins" USING btree ("package_id","email");--> statement-breakpoint
CREATE INDEX "package_comments_package_idx" ON "package_comments" USING btree ("package_id","created_at");--> statement-breakpoint
CREATE INDEX "package_comments_author_idx" ON "package_comments" USING btree ("author_id");--> statement-breakpoint
CREATE UNIQUE INDEX "package_shares_email_idx" ON "package_shares" USING btree ("package_id","email");