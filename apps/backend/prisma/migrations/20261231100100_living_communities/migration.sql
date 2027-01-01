-- CreateEnum
CREATE TYPE "CommunityMemberStatus" AS ENUM ('PENDING', 'MEMBER', 'REJECTED', 'WITHDRAWN', 'LEFT', 'REMOVED');

-- CreateEnum
CREATE TYPE "CommunityEventType" AS ENUM ('JOIN_REQUESTED', 'JOIN_WITHDRAWN', 'JOIN_APPROVED', 'JOIN_REJECTED', 'MEMBER_LEFT', 'MEMBER_REMOVED', 'COMMUNITY_ADMIN_GRANTED', 'COMMUNITY_ADMIN_REVOKED', 'COMMUNITY_PROPOSED', 'COMMUNITY_APPROVED', 'COMMUNITY_RETURNED', 'COMMUNITY_UNTAGGED');

-- AlterTable
ALTER TABLE "Community" ADD COLUMN     "proposedById" TEXT,
ADD COLUMN     "reviewReason" TEXT,
ADD COLUMN     "reviewStatus" "GameReviewStatus" NOT NULL DEFAULT 'APPROVED';

-- AlterTable
ALTER TABLE "ContentItem" ADD COLUMN     "communityId" TEXT;

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "communityId" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "communityEventId" TEXT,
ALTER COLUMN "eventId" DROP NOT NULL,
ALTER COLUMN "gameTitle" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CommunityMember" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "CommunityMemberStatus" NOT NULL DEFAULT 'PENDING',
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityEvent" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "type" "CommunityEventType" NOT NULL,
    "actorId" TEXT,
    "userId" TEXT,
    "note" TEXT,
    "itemTitle" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommunityMember_communityId_status_idx" ON "CommunityMember"("communityId", "status");

-- CreateIndex
CREATE INDEX "CommunityMember_userId_idx" ON "CommunityMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityMember_communityId_userId_key" ON "CommunityMember"("communityId", "userId");

-- CreateIndex
CREATE INDEX "CommunityEvent_communityId_createdAt_idx" ON "CommunityEvent"("communityId", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityEvent_actorId_idx" ON "CommunityEvent"("actorId");

-- CreateIndex
CREATE INDEX "CommunityEvent_userId_idx" ON "CommunityEvent"("userId");

-- CreateIndex
CREATE INDEX "Community_reviewStatus_idx" ON "Community"("reviewStatus");

-- CreateIndex
CREATE INDEX "Community_proposedById_idx" ON "Community"("proposedById");

-- CreateIndex
CREATE INDEX "ContentItem_communityId_idx" ON "ContentItem"("communityId");

-- CreateIndex
CREATE INDEX "Game_communityId_idx" ON "Game"("communityId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_communityEventId_recipientId_key" ON "Notification"("communityEventId", "recipientId");

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_communityEventId_fkey" FOREIGN KEY ("communityEventId") REFERENCES "CommunityEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Community" ADD CONSTRAINT "Community_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMember" ADD CONSTRAINT "CommunityMember_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMember" ADD CONSTRAINT "CommunityMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityEvent" ADD CONSTRAINT "CommunityEvent_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityEvent" ADD CONSTRAINT "CommunityEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityEvent" ADD CONSTRAINT "CommunityEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Сповіщення стосується рівно однієї події: гри або спільноти.
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_one_event" CHECK (num_nonnulls("eventId", "communityEventId") = 1);

-- Адміном спільноти може бути лише її учасник.
ALTER TABLE "CommunityMember" ADD CONSTRAINT "CommunityMember_admin_is_member" CHECK (NOT "isAdmin" OR status = 'MEMBER');
