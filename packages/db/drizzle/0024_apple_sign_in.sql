ALTER TABLE "users" ADD COLUMN "apple_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "users_apple_id_idx" ON "users" USING btree ("apple_id");