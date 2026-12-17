-- CreateEnum
CREATE TYPE "RegistrationSource" AS ENUM ('CSV', 'LINK', 'ADMIN');

-- CreateEnum
CREATE TYPE "PartnerRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'ENDED');

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "awayDays" DATE[] DEFAULT ARRAY[]::DATE[],
ADD COLUMN     "note" TEXT,
ADD COLUMN     "source" "RegistrationSource" NOT NULL DEFAULT 'CSV';

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "signupAskGender" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "signupAskPhone" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "signupClosesAt" TIMESTAMP(3),
ADD COLUMN     "signupCode" TEXT;

-- CreateTable
CREATE TABLE "PartnerRequest" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT,
    "toEmail" TEXT NOT NULL,
    "status" "PartnerRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "PartnerRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PartnerRequest_tournamentId_toEmail_idx" ON "PartnerRequest"("tournamentId", "toEmail");

-- CreateIndex
CREATE INDEX "PartnerRequest_fromId_idx" ON "PartnerRequest"("fromId");

-- CreateIndex
CREATE UNIQUE INDEX "Tournament_signupCode_key" ON "Tournament"("signupCode");

-- AddForeignKey
ALTER TABLE "PartnerRequest" ADD CONSTRAINT "PartnerRequest_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerRequest" ADD CONSTRAINT "PartnerRequest_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerRequest" ADD CONSTRAINT "PartnerRequest_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

