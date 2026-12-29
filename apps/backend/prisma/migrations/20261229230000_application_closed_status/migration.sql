-- Окремо від наступної міграції: нове значення enum не можна використати в тій самій транзакції.
ALTER TYPE "GameApplicationStatus" ADD VALUE IF NOT EXISTS 'CLOSED';
