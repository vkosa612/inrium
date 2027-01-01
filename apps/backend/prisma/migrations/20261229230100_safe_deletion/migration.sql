-- Ігри та заявки більше не зникають каскадом: база сама відмовить у такому видаленні.
ALTER TABLE "Game" DROP CONSTRAINT "Game_masterId_fkey";
ALTER TABLE "Game" ADD CONSTRAINT "Game_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GameApplication" DROP CONSTRAINT "GameApplication_gameId_fkey";
ALTER TABLE "GameApplication" ADD CONSTRAINT "GameApplication_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GameApplication" DROP CONSTRAINT "GameApplication_userId_fkey";
ALTER TABLE "GameApplication" ADD CONSTRAINT "GameApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Історія для заявок, поданих до появи журналу. Відновлюється лише те, що ще є в заявці;
-- позначка backfilled означає, що сповіщень за такими подіями бути не повинно.

-- 1. Останнє рішення (тільки якщо журнал про заявку ще нічого не знає). Хто саме вирішив, невідомо.
INSERT INTO "GameEvent" ("id", "gameId", "applicationId", "type", "actorRole", "data", "createdAt")
SELECT 'backfill-decision-' || a."id", a."gameId", a."id",
  (CASE a."status"
    WHEN 'APPROVED' THEN 'APPLICATION_APPROVED'
    WHEN 'REJECTED' THEN 'APPLICATION_REJECTED'
    WHEN 'REMOVED' THEN 'PLAYER_REMOVED'
    ELSE 'APPLICATION_WITHDRAWN'
  END)::"GameEventType",
  (CASE a."status" WHEN 'CANCELLED' THEN 'PLAYER' ELSE 'MASTER' END)::"GameEventActorRole",
  '{"backfilled": true}', a."updatedAt"
FROM "GameApplication" a
WHERE a."status" IN ('APPROVED', 'REJECTED', 'REMOVED', 'CANCELLED')
  AND NOT EXISTS (SELECT 1 FROM "GameEvent" e WHERE e."applicationId" = a."id");

-- 2. Перше подання. Текст беремо, лише якщо його не могла замінити новіша спроба.
INSERT INTO "GameEvent" ("id", "gameId", "applicationId", "type", "actorId", "actorRole", "note", "data", "createdAt")
SELECT 'backfill-submit-' || a."id", a."gameId", a."id", 'APPLICATION_SUBMITTED', a."userId", 'PLAYER',
  CASE WHEN EXISTS (
    SELECT 1 FROM "GameEvent" e WHERE e."applicationId" = a."id" AND e."type" = 'APPLICATION_SUBMITTED'
  ) THEN NULL ELSE a."message" END,
  '{"backfilled": true}', a."createdAt"
FROM "GameApplication" a
WHERE NOT EXISTS (
  SELECT 1 FROM "GameEvent" e
  WHERE e."applicationId" = a."id" AND e."type" = 'APPLICATION_SUBMITTED' AND e."data"->>'previousStatus' IS NULL
);

-- 3. Заявки, що досі чекають рішення у вже скасованих іграх.
INSERT INTO "GameEvent" ("id", "gameId", "applicationId", "type", "actorRole", "data", "createdAt")
SELECT 'backfill-close-' || a."id", a."gameId", a."id", 'APPLICATION_CLOSED', 'SYSTEM',
  '{"backfilled": true, "previousStatus": "PENDING"}', GREATEST(g."updatedAt", a."updatedAt")
FROM "GameApplication" a
JOIN "Game" g ON g."id" = a."gameId"
WHERE a."status" = 'PENDING' AND g."status" = 'CANCELLED';

UPDATE "GameApplication" a
SET "status" = 'CLOSED', "updatedAt" = CURRENT_TIMESTAMP
FROM "Game" g
WHERE g."id" = a."gameId" AND a."status" = 'PENDING' AND g."status" = 'CANCELLED';
