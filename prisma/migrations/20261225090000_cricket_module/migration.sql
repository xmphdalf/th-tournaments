-- Cricket (25 Dec): teams get a name, and each delivery is a BALL event. Additive only.
ALTER TYPE "MatchEventType" ADD VALUE 'BALL';

ALTER TABLE "Entry" ADD COLUMN "name" TEXT;
