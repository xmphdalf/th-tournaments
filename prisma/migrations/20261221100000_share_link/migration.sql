-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "shareCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Tournament_shareCode_key" ON "Tournament"("shareCode");
