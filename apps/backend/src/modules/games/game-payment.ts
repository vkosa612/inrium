import { BadRequestException } from '@nestjs/common';
import { GamePriceUnit } from '@prisma/client';

export const GAME_CURRENCIES = ['UAH', 'USD', 'EUR'] as const;
export type GameCurrency = (typeof GAME_CURRENCIES)[number];

export interface GamePaymentInput {
  isPaid?: boolean;
  priceMinor?: number | null;
  currency?: string | null;
  priceUnit?: GamePriceUnit | null;
}

export interface GamePaymentState {
  isPaid: boolean;
  priceMinor: number | null;
  currency: string | null;
  priceUnit: GamePriceUnit | null;
}

export function normalizeGamePayment(
  input: GamePaymentInput,
  existing?: GamePaymentState,
): GamePaymentState {
  const isPaid = input.isPaid ?? existing?.isPaid ?? false;
  if (!isPaid) {
    return { isPaid: false, priceMinor: null, currency: null, priceUnit: null };
  }

  const priceMinor =
    input.priceMinor !== undefined ? input.priceMinor : (existing?.priceMinor ?? null);
  const currency =
    input.currency !== undefined ? input.currency : (existing?.currency ?? null);
  const priceUnit =
    input.priceUnit !== undefined ? input.priceUnit : (existing?.priceUnit ?? null);

  if (priceMinor == null) {
    throw new BadRequestException('Для платної гри вкажіть вартість');
  }
  if (!Number.isInteger(priceMinor) || priceMinor < 0) {
    throw new BadRequestException('Вартість не може бути відʼємною');
  }
  if (!currency || !GAME_CURRENCIES.includes(currency as GameCurrency)) {
    throw new BadRequestException('Валюта має входити до підтримуваного списку');
  }
  if (!priceUnit) {
    throw new BadRequestException('Для платної гри вкажіть одиницю оплати');
  }

  return { isPaid: true, priceMinor, currency, priceUnit };
}
