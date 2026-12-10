-- End tournament (10 Dec): set when an admin ends it early; Reopen clears it.
ALTER TABLE "Tournament" ADD COLUMN "endedAt" TIMESTAMP(3);
