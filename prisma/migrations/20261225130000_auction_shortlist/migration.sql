-- CreateTable
CREATE TABLE "AuctionShortlist" (
    "gameId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuctionShortlist_pkey" PRIMARY KEY ("gameId","ownerId","playerId")
);

-- CreateIndex
CREATE INDEX "AuctionShortlist_gameId_ownerId_idx" ON "AuctionShortlist"("gameId", "ownerId");

-- AddForeignKey
ALTER TABLE "AuctionShortlist" ADD CONSTRAINT "AuctionShortlist_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

