import { ConflictException } from '@nestjs/common';
import { GameStatus } from '@prisma/client';
import {
  allowedStatusTransitions,
  assertCanApply,
  assertCanApprove,
  assertCanLeave,
  assertCapacityNotBelowApproved,
  assertRemovalCooldownElapsed,
  assertCreateStatus,
  assertStatusTransition,
  GAME_STATUS_TRANSITIONS,
  nextRecruitmentStatus,
} from '../src/modules/games/game-lifecycle';

describe('Матриця статусів гри', () => {
  it.each([
    [GameStatus.DRAFT, GameStatus.OPEN],
    [GameStatus.DRAFT, GameStatus.CANCELLED],
    [GameStatus.OPEN, GameStatus.FULL],
    [GameStatus.OPEN, GameStatus.IN_PROGRESS],
    [GameStatus.FULL, GameStatus.OPEN],
    [GameStatus.IN_PROGRESS, GameStatus.FINISHED],
  ] as const)('дозволяє %s → %s', (from, to) => {
    expect(() => assertStatusTransition(from, to)).not.toThrow();
  });

  it.each([
    [GameStatus.FINISHED, GameStatus.OPEN],
    [GameStatus.CANCELLED, GameStatus.OPEN],
    [GameStatus.DRAFT, GameStatus.FINISHED],
    [GameStatus.IN_PROGRESS, GameStatus.OPEN],
    [GameStatus.OPEN, GameStatus.FINISHED],
  ] as const)('забороняє %s → %s', (from, to) => {
    expect(() => assertStatusTransition(from, to)).toThrow(ConflictException);
  });

  it('FINISHED і CANCELLED термінальні', () => {
    expect(allowedStatusTransitions(GameStatus.FINISHED)).toEqual([]);
    expect(allowedStatusTransitions(GameStatus.CANCELLED)).toEqual([]);
    expect(GAME_STATUS_TRANSITIONS.FINISHED).toEqual([]);
  });

  it('нову гру не можна створити одразу завершеною', () => {
    expect(() => assertCreateStatus(GameStatus.FINISHED)).toThrow();
    expect(() => assertCreateStatus(GameStatus.OPEN)).not.toThrow();
  });
});

describe('Заявки, approve і місткість', () => {
  it('не приймає заявку на скасовану, завершену чи вже розпочату гру', () => {
    expect(() =>
      assertCanApply({ status: GameStatus.CANCELLED, startsAt: null, maxPlayers: 4 }, 0),
    ).toThrow(ConflictException);
    expect(() =>
      assertCanApply({ status: GameStatus.FINISHED, startsAt: null, maxPlayers: 4 }, 0),
    ).toThrow(ConflictException);
    expect(() =>
      assertCanApply(
        { status: GameStatus.OPEN, startsAt: new Date(Date.now() - 1000), maxPlayers: 4 },
        0,
      ),
    ).toThrow(/вже почалася/);
  });

  it('не дозволяє approve у CANCELLED/FINISHED', () => {
    expect(() => assertCanApprove(GameStatus.CANCELLED)).toThrow(ConflictException);
    expect(() => assertCanApprove(GameStatus.FINISHED)).toThrow(ConflictException);
    expect(() => assertCanApprove(GameStatus.OPEN)).not.toThrow();
  });

  it('не дає зменшити місткість нижче схвалених', () => {
    expect(() => assertCapacityNotBelowApproved(1, 2)).toThrow(/уже схвалено 2/);
    expect(() => assertCapacityNotBelowApproved(2, 2)).not.toThrow();
  });

  it('збільшення місткості відкриває авто-FULL, але не явне FULL майстра', () => {
    expect(
      nextRecruitmentStatus({
        status: GameStatus.FULL,
        maxPlayers: 4,
        approvedCount: 1,
        previousMaxPlayers: 1,
        capacityIncreased: true,
      }),
    ).toBe(GameStatus.OPEN);

    expect(
      nextRecruitmentStatus({
        status: GameStatus.FULL,
        maxPlayers: 4,
        approvedCount: 1,
        previousMaxPlayers: 4,
        capacityIncreased: false,
      }),
    ).toBe(GameStatus.FULL);
  });

  it('блокує повторну заявку під час cooldown після виключення', () => {
    expect(() =>
      assertRemovalCooldownElapsed('REMOVED', new Date(), new Date(), 7),
    ).toThrow(/cooldown|Повторна заявка|доступна/);
    expect(() =>
      assertRemovalCooldownElapsed('REMOVED', new Date(Date.now() - 8 * 24 * 60 * 60 * 1000), new Date(), 7),
    ).not.toThrow();
  });

  it('дозволяє вийти лише схваленому гравцю з незавершеної гри', () => {
    expect(() => assertCanLeave(GameStatus.OPEN, 'APPROVED')).not.toThrow();
    expect(() => assertCanLeave(GameStatus.OPEN, 'PENDING')).toThrow();
    expect(() => assertCanLeave(GameStatus.FINISHED, 'APPROVED')).toThrow();
  });

  it('не відкриває завершену гру після зміни місткості', () => {
    expect(
      nextRecruitmentStatus({
        status: GameStatus.FINISHED,
        maxPlayers: 8,
        approvedCount: 1,
        previousMaxPlayers: 4,
        capacityIncreased: true,
      }),
    ).toBe(GameStatus.FINISHED);
  });
});
