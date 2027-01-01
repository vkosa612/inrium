import type { AccountDto, MeDto } from '../dto/auth-response.dto';

export type UserPublic = AccountDto;

/** Токени існують лише у HttpOnly cookie й ніколи не потрапляють у JSON. */
export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  accessMaxAgeSeconds: number;
  refreshMaxAgeSeconds: number;
}

/** Результат login: cookie-токени + публічний користувач (для JSON). */
export interface LoginResult {
  tokens: IssuedTokens;
  user: MeDto;
}

/** Результат refresh. `tokens.refreshToken` порожній, якщо refresh вже ротовано паралельним запитом. */
export interface RefreshResult {
  tokens: Omit<IssuedTokens, 'refreshToken' | 'refreshMaxAgeSeconds'> & {
    refreshToken: string | null;
    refreshMaxAgeSeconds: number | null;
  };
  user: UserPublic;
}
