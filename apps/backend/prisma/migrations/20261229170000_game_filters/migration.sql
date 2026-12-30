-- Інформаційні параметри оголошення гри: вартість і придатність для новачків.
-- Існуючі ігри не видаляються і не переписуються: безпечні значення за замовчуванням.

CREATE TYPE "GamePriceUnit" AS ENUM ('SESSION', 'CAMPAIGN', 'PLAYER_SESSION');

ALTER TABLE "Game" ADD COLUMN "isPaid" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Game" ADD COLUMN "priceMinor" INTEGER;
ALTER TABLE "Game" ADD COLUMN "currency" TEXT;
ALTER TABLE "Game" ADD COLUMN "priceUnit" "GamePriceUnit";
ALTER TABLE "Game" ADD COLUMN "beginnerFriendly" BOOLEAN NOT NULL DEFAULT false;
