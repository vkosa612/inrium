-- Rollback для 20261229210000_application_history_leave.
-- Не запускати автоматично. Перед відкатом зробити backup.
-- Значення enum LEFT у PostgreSQL саме по собі не видаляється без пересоздання типу.

DROP TABLE IF EXISTS "Notification";
DROP TABLE IF EXISTS "GameApplicationEvent";
ALTER TABLE "GameApplication" DROP COLUMN IF EXISTS "removedAt";
ALTER TABLE "User" DROP COLUMN IF EXISTS "anonymizedAt";
