-- Matches added by hand after the fixtures (requirements §13, 8 Dec): a play-off counts in the
-- standings, a friendly doesn't.
ALTER TABLE "Match" ADD COLUMN "added" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Match" ADD COLUMN "counts" BOOLEAN NOT NULL DEFAULT true;
