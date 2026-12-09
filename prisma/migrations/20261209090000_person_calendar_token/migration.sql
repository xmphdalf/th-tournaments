-- A private, self-updating calendar feed per person (requirements §13, decided 9 Dec).
ALTER TABLE "Person" ADD COLUMN "calendarToken" TEXT;
CREATE UNIQUE INDEX "Person_calendarToken_key" ON "Person"("calendarToken");
