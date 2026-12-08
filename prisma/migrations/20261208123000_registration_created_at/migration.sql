-- When the registration first came in, to tell who signed up after a game was set up
-- (requirements §5.7). Rows from before this change count as early.
ALTER TABLE "Registration" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Registration" SET "createdAt" = TIMESTAMP '2000-01-01 00:00:00';
