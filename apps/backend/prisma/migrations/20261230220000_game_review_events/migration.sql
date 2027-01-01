-- Окремо від наступної міграції: нове значення enum не можна використати в тій самій транзакції.
ALTER TYPE "GameEventType" ADD VALUE IF NOT EXISTS 'GAME_APPROVED';
ALTER TYPE "GameEventType" ADD VALUE IF NOT EXISTS 'GAME_RETURNED';
ALTER TYPE "GameEventType" ADD VALUE IF NOT EXISTS 'GAME_REMOVED';
