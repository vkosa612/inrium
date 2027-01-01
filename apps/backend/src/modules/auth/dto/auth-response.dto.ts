import { UserRole, UserStatus } from '@prisma/client';

export class CsrfTokenDto {
  csrfToken!: string;
}

export class AccountDto {
  id!: string;
  email!: string;
  displayName!: string;
  role!: UserRole;
  status!: UserStatus;
  /** Перевіряє ігри та скарги; додається до будь-якої ролі. */
  isModerator!: boolean;
  /** Пише статті в блог; додається до будь-якої ролі. */
  isAuthor!: boolean;
  avatarUrl!: string | null;
  bio!: string | null;
  emailVerified?: boolean;
  gameEmailsEnabled?: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class MeDto extends AccountDto {
  /** Є власні ігри, навіть якщо роль майстра вже забрали. */
  hasGames!: boolean;
}

export class LoginResponseDto {
  user!: MeDto;
}

export class RefreshResponseDto {
  user!: AccountDto;
}
