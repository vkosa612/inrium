-- Історія заявок, добровільний вихід, cooldown і внутрішні сповіщення.
-- Не видаляє ігри, заявки чи користувачів.
-- Rollback: rollback.sql. Перед застосуванням на середовищі з даними зробити backup.

ALTER TYPE "GameApplicationStatus" ADD VALUE IF NOT EXISTS 'LEFT';

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "anonymizedAt" TIMESTAMP(3);

ALTER TABLE "GameApplication" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "GameApplicationEvent" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "actorId" TEXT,
  "fromStatus" "GameApplicationStatus",
  "toStatus" "GameApplicationStatus" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GameApplicationEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GameApplicationEvent_applicationId_createdAt_idx"
  ON "GameApplicationEvent"("applicationId", "createdAt");

ALTER TABLE "GameApplicationEvent"
  DROP CONSTRAINT IF EXISTS "GameApplicationEvent_applicationId_fkey";
ALTER TABLE "GameApplicationEvent"
  ADD CONSTRAINT "GameApplicationEvent_applicationId_fkey"
  FOREIGN KEY ("applicationId") REFERENCES "GameApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GameApplicationEvent"
  DROP CONSTRAINT IF EXISTS "GameApplicationEvent_actorId_fkey";
ALTER TABLE "GameApplicationEvent"
  ADD CONSTRAINT "GameApplicationEvent_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "href" TEXT,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

ALTER TABLE "Notification" DROP CONSTRAINT IF EXISTS "Notification_userId_fkey";
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Початкова історія для вже існуючих заявок: один запис із поточним статусом.
INSERT INTO "GameApplicationEvent" ("id", "applicationId", "actorId", "fromStatus", "toStatus", "createdAt")
SELECT 'seed-' || a.id, a.id, a."userId", NULL, a.status, a."createdAt"
FROM "GameApplication" a
WHERE NOT EXISTS (
  SELECT 1 FROM "GameApplicationEvent" e WHERE e."applicationId" = a.id
);
