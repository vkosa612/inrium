-- Чистка моделі. Незворотна: перед випуском потрібна резервна копія бази
-- (перевірки — у PRODUCTION_CHECKLIST.md). Усе в одній транзакції: або вся чистка, або нічого.
BEGIN;

-- Ігрові системи живуть лише в таблиці GameSystem. Матеріали старих типів не губимо:
-- вони стають статтями в архіві, звідки редактор може повернути потрібне.
UPDATE "ContentItem"
SET "type" = 'ARTICLE', "status" = 'ARCHIVED', "isFeatured" = false
WHERE "type" IN ('GAME_SYSTEM', 'KIT');

DELETE FROM "Bookmark" WHERE "targetType" = 'KIT';
DELETE FROM "HomePageBlock" WHERE "type" IN ('HERO', 'KITS', 'CUSTOM');

-- Поля й таблиці, які ніхто не читає.
ALTER TABLE "Game" DROP COLUMN "systemId";
ALTER TABLE "ContentItem" DROP COLUMN "showOnHomePage";
ALTER TABLE "Category" DROP COLUMN "type";
ALTER TABLE "HomePageBlock" DROP COLUMN "config";
DROP TABLE "Kit";
DROP TABLE "HomeBanner";

-- PostgreSQL не вміє прибирати значення з переліку, тому тип створюється заново.
ALTER TYPE "ContentType" RENAME TO "ContentType_old";
CREATE TYPE "ContentType" AS ENUM ('NEWS', 'ARTICLE', 'HELP_PAGE');
ALTER TABLE "ContentItem" ALTER COLUMN "type" TYPE "ContentType" USING ("type"::text::"ContentType");
DROP TYPE "ContentType_old";

ALTER TYPE "HomePageBlockType" RENAME TO "HomePageBlockType_old";
CREATE TYPE "HomePageBlockType" AS ENUM ('FEATURED_GRID', 'LATEST_NEWS', 'POPULAR_ARTICLES', 'GAMES', 'GAME_SYSTEMS', 'HELP', 'COMMUNITIES');
ALTER TABLE "HomePageBlock" ALTER COLUMN "type" TYPE "HomePageBlockType" USING ("type"::text::"HomePageBlockType");
DROP TYPE "HomePageBlockType_old";

ALTER TYPE "BookmarkTargetType" RENAME TO "BookmarkTargetType_old";
CREATE TYPE "BookmarkTargetType" AS ENUM ('CONTENT', 'HELP', 'SYSTEM');
ALTER TABLE "Bookmark" ALTER COLUMN "targetType" TYPE "BookmarkTargetType" USING ("targetType"::text::"BookmarkTargetType");
DROP TYPE "BookmarkTargetType_old";

COMMIT;
