-- CreateEnum
CREATE TYPE "GameReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'RETURNED');

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "changedAfterReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reviewReason" TEXT,
ADD COLUMN     "reviewStatus" "GameReviewStatus";

-- CreateIndex
CREATE INDEX "Game_reviewStatus_idx" ON "Game"("reviewStatus");

-- Уже опубліковані ігри лишаються на сайті без перевірки.
UPDATE "Game" SET "reviewStatus" = 'APPROVED' WHERE "status" <> 'DRAFT';
