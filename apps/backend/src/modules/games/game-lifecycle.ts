import { BadRequestException, ConflictException } from '@nestjs/common';
import { GameStatus } from '@prisma/client';

/** Дозволені ручні переходи статусу. Автосинхронізація OPEN↔FULL описана окремо. */
export const GAME_STATUS_TRANSITIONS: Record<GameStatus, readonly GameStatus[]> = {
  DRAFT: [GameStatus.OPEN, GameStatus.CANCELLED],
  OPEN: [GameStatus.DRAFT, GameStatus.FULL, GameStatus.IN_PROGRESS, GameStatus.CANCELLED],
  FULL: [GameStatus.OPEN, GameStatus.IN_PROGRESS, GameStatus.CANCELLED],
  IN_PROGRESS: [GameStatus.FINISHED, GameStatus.CANCELLED],
  FINISHED: [],
  CANCELLED: [],
};

export const CREATE_STATUSES: readonly GameStatus[] = [GameStatus.DRAFT, GameStatus.OPEN];

export function allowedStatusTransitions(from: GameStatus): GameStatus[] {
  return [...GAME_STATUS_TRANSITIONS[from]];
}

export function assertCreateStatus(status: GameStatus): void {
  if (!CREATE_STATUSES.includes(status)) {
    throw new BadRequestException('Нову гру можна створити лише як чернетку або відкритий набір.');
  }
}

export function assertStatusTransition(from: GameStatus, to: GameStatus): void {
  if (from === to) return;
  if (!GAME_STATUS_TRANSITIONS[from].includes(to)) {
    throw new ConflictException(`Перехід зі статусу ${from} до ${to} заборонений.`);
  }
}

export function gameHasStarted(startsAt: Date | null | undefined, now = new Date()): boolean {
  return startsAt != null && startsAt.getTime() <= now.getTime();
}

export function assertCanApply(game: {
  status: GameStatus;
  startsAt: Date | null;
  maxPlayers: number | null;
}, approvedCount: number): void {
  if (game.status === GameStatus.FULL) {
    throw new ConflictException('Набір на цю гру вже закрито.');
  }
  if (game.status !== GameStatus.OPEN) {
    throw new ConflictException('Гра не відкрита для заявок.');
  }
  if (gameHasStarted(game.startsAt)) {
    throw new ConflictException('Гра вже почалася. Нові заявки не приймаються, доки дату не перенесено.');
  }
  if (game.maxPlayers != null && approvedCount >= game.maxPlayers) {
    throw new ConflictException('У грі вже набрано максимальну кількість гравців.');
  }
}

export const DEFAULT_REMOVAL_COOLDOWN_DAYS = 7;

export function removalCooldownEndsAt(
  removedAt: Date | null | undefined,
  cooldownDays = DEFAULT_REMOVAL_COOLDOWN_DAYS,
): Date | null {
  if (!removedAt || cooldownDays <= 0) return null;
  return new Date(removedAt.getTime() + cooldownDays * 24 * 60 * 60 * 1000);
}

export function assertRemovalCooldownElapsed(
  status: string,
  removedAt: Date | null | undefined,
  now = new Date(),
  cooldownDays = DEFAULT_REMOVAL_COOLDOWN_DAYS,
): void {
  if (status !== 'REMOVED') return;
  const endsAt = removalCooldownEndsAt(removedAt, cooldownDays);
  if (endsAt && endsAt.getTime() > now.getTime()) {
    throw new ConflictException(
      `Після виключення повторна заявка буде доступна з ${endsAt.toISOString()}.`,
    );
  }
}

export function assertCanLeave(gameStatus: GameStatus, applicationStatus: string): void {
  if (applicationStatus !== 'APPROVED') {
    throw new ConflictException('Вийти з гри можна лише після схвалення заявки.');
  }
  if (gameStatus === GameStatus.FINISHED || gameStatus === GameStatus.CANCELLED) {
    throw new ConflictException('З завершеної або скасованої гри вийти вже не можна.');
  }
}

export function assertCanApprove(status: GameStatus): void {
  if (status !== GameStatus.OPEN && status !== GameStatus.FULL) {
    throw new ConflictException('Схвалювати заявки можна лише поки триває набір або склад щойно заповнено.');
  }
}

export function normalizeTimeZone(value?: string | null): string {
  const timeZone = value?.trim() || 'Europe/Kyiv';
  try {
    Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return timeZone;
  } catch {
    throw new BadRequestException('Невідомий часовий пояс. Вкажіть ідентифікатор IANA, наприклад Europe/Kyiv.');
  }
}

export function assertCapacityNotBelowApproved(maxPlayers: number | null | undefined, approvedCount: number): void {
  if (maxPlayers != null && maxPlayers < approvedCount) {
    throw new BadRequestException(
      `Не можна зменшити місткість до ${maxPlayers}: уже схвалено ${approvedCount} учасників.`,
    );
  }
}

/**
 * Узгоджує OPEN/FULL із місткістю.
 * Явне FULL майстра при неповному складі не відкривається автоматично.
 * Завершені, скасовані, чернетки й ігри в процесі не чіпаємо.
 */
export function nextRecruitmentStatus(input: {
  status: GameStatus;
  maxPlayers: number | null;
  approvedCount: number;
  previousMaxPlayers?: number | null;
  capacityIncreased?: boolean;
}): GameStatus {
  const { status, maxPlayers, approvedCount } = input;
  if (status !== GameStatus.OPEN && status !== GameStatus.FULL) return status;
  if (maxPlayers == null || maxPlayers <= 0) return status;

  if (approvedCount >= maxPlayers) return GameStatus.FULL;

  if (status === GameStatus.FULL) {
    const wasAutoFull =
      input.previousMaxPlayers != null && approvedCount >= input.previousMaxPlayers;
    if (input.capacityIncreased && wasAutoFull) return GameStatus.OPEN;
    return GameStatus.FULL;
  }

  return GameStatus.OPEN;
}
