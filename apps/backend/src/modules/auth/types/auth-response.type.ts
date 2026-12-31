import { UserRole, UserStatus } from '@prisma/client';

export interface UserPublic {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  isModerator: boolean;
  isAuthor: boolean;
  avatarUrl: string | null;
  bio: string | null;
  emailVerified?: boolean;
  gameEmailsEnabled?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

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
  user: MeResult;
}

/** Результат refresh. `tokens.refreshToken` порожній, якщо refresh вже ротовано паралельним запитом. */
export interface RefreshResult {
  tokens: Omit<IssuedTokens, 'refreshToken' | 'refreshMaxAgeSeconds'> & {
    refreshToken: string | null;
    refreshMaxAgeSeconds: number | null;
  };
  user: UserPublic;
}

/** Fields returned on GET /auth/me */
export interface MeResult extends UserPublic {
  /** Є власні ігри: ними можна керувати й без ролі майстра. */
  hasGames: boolean;
}
