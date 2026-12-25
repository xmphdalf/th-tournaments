-- CreateTable
CREATE TABLE "CricketAuction" (
    "gameId" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CricketAuction_pkey" PRIMARY KEY ("gameId")
);

-- AddForeignKey
ALTER TABLE "CricketAuction" ADD CONSTRAINT "CricketAuction_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

