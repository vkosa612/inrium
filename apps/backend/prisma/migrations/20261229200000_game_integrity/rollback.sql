-- Rollback для 20261229200000_game_integrity.
-- Не запускати автоматично. Перед відкатом зробити backup.
-- Увага: після self-delete користувачі вже знеособлені; rollback FK не відновлює персональні дані.

ALTER TABLE "GameApplication" DROP CONSTRAINT "GameApplication_userId_fkey";
ALTER TABLE "GameApplication" ADD CONSTRAINT "GameApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Game" DROP CONSTRAINT "Game_masterId_fkey";
ALTER TABLE "Game" ADD CONSTRAINT "Game_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Game" DROP COLUMN "timeZone";
