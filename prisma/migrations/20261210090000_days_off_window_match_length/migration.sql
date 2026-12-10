-- Daily window and days off on the tournament, match length on the game (10 Dec).
ALTER TABLE "Tournament" ADD COLUMN "dayStart" INTEGER NOT NULL DEFAULT 1080;
ALTER TABLE "Tournament" ADD COLUMN "dayEnd" INTEGER NOT NULL DEFAULT 1320;
ALTER TABLE "Tournament" ADD COLUMN "daysOff" DATE[] NOT NULL DEFAULT ARRAY[]::DATE[];
ALTER TABLE "Game" ADD COLUMN "matchMinutes" INTEGER NOT NULL DEFAULT 30;
-- Tournaments made before this keep their games' earlier first-match times inside the window.
UPDATE "Tournament" t SET "dayStart" = g.first
FROM (SELECT "tournamentId", min("firstMatch") AS first FROM "Game" GROUP BY "tournamentId") g
WHERE g."tournamentId" = t.id AND g.first < t."dayStart";
