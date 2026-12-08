-- Every event a person ticked on the form, with the partner as typed, kept even for games the
-- tournament doesn't run yet, so adding the game later fills it without a new upload.
ALTER TABLE "Registration" ADD COLUMN "events" JSONB NOT NULL DEFAULT '[]';
