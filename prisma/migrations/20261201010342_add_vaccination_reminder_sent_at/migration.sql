/*
  Warnings:

  - Made the column `email` on table `guardians` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "guardians" ALTER COLUMN "email" SET NOT NULL,
ALTER COLUMN "phone" DROP NOT NULL;

-- AlterTable
ALTER TABLE "vaccinations" ADD COLUMN     "reminder_sent_at" TIMESTAMP(3);
