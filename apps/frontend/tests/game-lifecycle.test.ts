import { describe, expect, it } from 'vitest';
import { allowedStatusOptions } from '@/lib/game-lifecycle';

describe('UI статусів гри', () => {
  it('для OPEN показує лише поточний статус і дозволені переходи', () => {
    expect(allowedStatusOptions('OPEN')).toEqual(['OPEN', 'DRAFT', 'FULL', 'IN_PROGRESS', 'CANCELLED']);
    expect(allowedStatusOptions('OPEN')).not.toContain('FINISHED');
  });

  it('для FINISHED не пропонує довільних статусів', () => {
    expect(allowedStatusOptions('FINISHED')).toEqual(['FINISHED']);
  });
});
