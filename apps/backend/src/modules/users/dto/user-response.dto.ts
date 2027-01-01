import { UserRole, UserStatus } from '@prisma/client';
import { PaginatedDto } from '../../../common/dto/responses.dto';

export class PublicProfileDto {
  id!: string;
  displayName!: string;
  role!: UserRole;
  avatarUrl!: string | null;
  bio!: string | null;
  createdAt!: Date;
}

export class AdminUserDto {
  id!: string;
  email!: string;
  displayName!: string;
  role!: UserRole;
  status!: UserStatus;
  isModerator!: boolean;
  isAuthor!: boolean;
  avatarUrl!: string | null;
  bio!: string | null;
  emailVerified!: boolean;
  gameEmailsEnabled!: boolean;
  blockedAt!: Date | null;
  blockReason!: string | null;
  createdAt!: Date;
  updatedAt!: Date;
}

export class AdminUserListDto extends PaginatedDto {
  items!: AdminUserDto[];
}

export class CancelledGameDto {
  id!: string;
  title!: string;
  startsAt!: Date | null;
  approvedCount!: number;
  pendingCount!: number;
}

export class DeletionPreviewDto {
  /** Ігри, які буде скасовано: у них є заявки гравців. */
  cancelledGames!: CancelledGameDto[];
  /** Ігри без жодної заявки: зникнуть повністю. */
  deletedGameCount!: number;
  /** Власні активні заявки на чужі ігри, які буде відкликано. */
  withdrawnApplicationCount!: number;
}

export class BlockPreviewDto {
  cancelledGames!: CancelledGameDto[];
  /** Майбутні ігри без заявок: повернуться в чернетки. */
  draftedGameCount!: number;
  withdrawnApplicationCount!: number;
}
