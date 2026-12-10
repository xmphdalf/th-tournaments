-- Default scorers per game (10 Dec): set-up shares the generated matches out between them.
ALTER TABLE "Game" ADD COLUMN "scorerIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
