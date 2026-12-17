-- Cricket history for the 2027 Coming soon page (17 Dec): one row per past player, with their
-- TH Score and career totals, imported by scripts/import-cricket-history.ts. Adds a table only.
-- CreateTable
CREATE TABLE "CricketPlayer" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "alsoCalled" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "email" TEXT,
    "emailConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "personId" TEXT,
    "thScore" INTEGER NOT NULL,
    "matches" INTEGER NOT NULL,
    "seasons" INTEGER NOT NULL,
    "runs" INTEGER NOT NULL,
    "innings" INTEGER NOT NULL,
    "ballsFaced" INTEGER NOT NULL,
    "highest" INTEGER,
    "highestNotOut" BOOLEAN NOT NULL DEFAULT false,
    "fours" INTEGER NOT NULL,
    "sixes" INTEGER NOT NULL,
    "wickets" INTEGER NOT NULL,
    "ballsBowled" INTEGER NOT NULL,
    "runsConceded" INTEGER NOT NULL,
    "catches" INTEGER NOT NULL,
    "runOuts" INTEGER NOT NULL,
    "stumpings" INTEGER NOT NULL,
    "titles" INTEGER NOT NULL,
    "playerOfMatch" INTEGER NOT NULL,
    "battingHand" TEXT,
    "bowlingStyle" TEXT,
    "sourceVersion" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CricketPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CricketPlayer_email_key" ON "CricketPlayer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "CricketPlayer_personId_key" ON "CricketPlayer"("personId");

-- AddForeignKey
ALTER TABLE "CricketPlayer" ADD CONSTRAINT "CricketPlayer_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
