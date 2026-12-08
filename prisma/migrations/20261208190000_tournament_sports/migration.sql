-- The sports a tournament runs. Singles/doubles are chosen in each sport's set-up (8 Dec).
ALTER TABLE "Tournament" ADD COLUMN "sports" "Sport"[] NOT NULL DEFAULT ARRAY[]::"Sport"[];

-- Existing tournaments run the sports of their games.
UPDATE "Tournament" t SET "sports" = sub.sports
FROM (
  SELECT "tournamentId", array_agg(DISTINCT "sport") AS sports
  FROM "Game" WHERE "sport" <> 'CRICKET' GROUP BY "tournamentId"
) sub
WHERE sub."tournamentId" = t.id;
