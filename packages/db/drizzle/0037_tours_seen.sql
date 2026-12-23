ALTER TABLE "users" ADD COLUMN "tours_seen" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- People who already use RiggStudio aren't first-time users: no tour opens on them by itself (the ? menu has them).
UPDATE "users" SET "tours_seen" = '["dashboard","project","sketch","flowmap","bom","proposal","invoice"]'::jsonb;
