-- AlterTable
ALTER TABLE "Person" ADD COLUMN     "emailAliases" TEXT[] DEFAULT ARRAY[]::TEXT[];
