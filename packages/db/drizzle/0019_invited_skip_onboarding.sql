-- People who signed up after being shared a project (or with a pending team
-- invite for their email) skip onboarding; clear it for anyone still waiting.
UPDATE "users" SET "onboarded_at" = now()
WHERE "onboarded_at" IS NULL
  AND (
    EXISTS (SELECT 1 FROM "project_members" pm WHERE pm."email" = "users"."email")
    OR EXISTS (SELECT 1 FROM "invites" i WHERE i."email" = "users"."email" AND i."accepted_at" IS NULL AND i."expires_at" > now())
  );
