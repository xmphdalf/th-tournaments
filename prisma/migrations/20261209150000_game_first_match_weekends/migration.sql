-- First match of the day (minutes after midnight IST) and whether generated times use weekends.
ALTER TABLE "Game" ADD COLUMN "firstMatch" INTEGER NOT NULL DEFAULT 1080;
ALTER TABLE "Game" ADD COLUMN "weekends" BOOLEAN NOT NULL DEFAULT false;
