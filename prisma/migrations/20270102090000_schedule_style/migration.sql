-- CreateEnum
CREATE TYPE "ScheduleStyle" AS ENUM ('SPREAD', 'FILL');

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "finalOnLastDay" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scheduleStyle" "ScheduleStyle" NOT NULL DEFAULT 'SPREAD';
