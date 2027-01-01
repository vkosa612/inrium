import { BookmarkTargetType } from '@prisma/client';

export class BookmarkDto {
  id!: string;
  targetType!: BookmarkTargetType;
  targetId!: string;
  createdAt!: string;
  title!: string | null;
  slug!: string | null;
  url!: string | null;
  excerpt!: string | null;
  imageUrl!: string | null;
  /** Матеріал видалено або знято з публікації. */
  unavailable!: boolean;
}

export class BookmarkCheckDto {
  bookmarked!: boolean;
  bookmarkId!: string | null;
}
