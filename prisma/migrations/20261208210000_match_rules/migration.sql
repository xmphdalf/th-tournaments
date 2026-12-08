-- Each match keeps its own copy of its game's rules, so a rule edit only reaches matches not started.
ALTER TABLE "Match" ADD COLUMN "rules" JSONB;
