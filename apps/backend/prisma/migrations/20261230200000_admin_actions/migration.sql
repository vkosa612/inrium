-- CreateEnum
CREATE TYPE "AdminActionType" AS ENUM ('ROLE_CHANGED', 'MODERATOR_GRANTED', 'MODERATOR_REVOKED', 'AUTHOR_GRANTED', 'AUTHOR_REVOKED', 'USER_BLOCKED', 'USER_UNBLOCKED', 'GAME_APPROVED', 'GAME_RETURNED', 'GAME_REMOVED', 'REPORT_ACCEPTED', 'REPORT_REJECTED', 'GAME_EDITED', 'GAME_CANCELLED', 'GAME_DELETED', 'APPLICATION_APPROVED', 'APPLICATION_REJECTED', 'APPLICATION_CANCELLED', 'PLAYER_REMOVED');

-- CreateEnum
CREATE TYPE "AdminActionTarget" AS ENUM ('USER', 'GAME');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isModerator" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AdminAction" (
    "id" TEXT NOT NULL,
    "type" "AdminActionType" NOT NULL,
    "actorId" TEXT,
    "targetType" "AdminActionTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetTitle" TEXT,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminAction_createdAt_idx" ON "AdminAction"("createdAt");

-- CreateIndex
CREATE INDEX "AdminAction_actorId_idx" ON "AdminAction"("actorId");

-- CreateIndex
CREATE INDEX "AdminAction_targetType_targetId_idx" ON "AdminAction"("targetType", "targetId");

-- AddForeignKey
ALTER TABLE "AdminAction" ADD CONSTRAINT "AdminAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

