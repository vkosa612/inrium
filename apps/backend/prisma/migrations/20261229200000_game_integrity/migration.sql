-- Безпечна міграція цілісності LFG.
-- Не видаляє ігри, заявки чи користувачів.
-- Rollback: повернути ON DELETE CASCADE для Game.masterId і GameApplication.userId та прибрати колонку timeZone.
-- Перед застосуванням на середовищі з даними зробити backup (scripts/backup.sh).

ALTER TABLE "Game" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'Europe/Kyiv';

ALTER TABLE "Game" DROP CONSTRAINT "Game_masterId_fkey";
ALTER TABLE "Game" ADD CONSTRAINT "Game_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GameApplication" DROP CONSTRAINT "GameApplication_userId_fkey";
ALTER TABLE "GameApplication" ADD CONSTRAINT "GameApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
