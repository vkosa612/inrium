import { ContentStatus, ContentType, GameReviewStatus } from '@prisma/client';
import { CommunityTagDto, CoverFrameDto, PaginatedDto, PersonDto } from '../../../common/dto/responses.dto';

export class CategoryDto {
  id!: string;
  name!: string;
  slug!: string;
}

export class TagDto {
  id!: string;
  name!: string;
  slug!: string;
}

export class ContentTagDto {
  tag!: TagDto;
}

export class ContentCommunityDto extends CommunityTagDto {
  isPublished!: boolean;
  reviewStatus!: GameReviewStatus;
}

export class ContentBaseDto extends CoverFrameDto {
  id!: string;
  slug!: string;
  type!: ContentType;
  status!: ContentStatus;
  title!: string;
  excerpt!: string | null;
  coverImageUrl!: string | null;
  isFeatured!: boolean;
  publishedAt!: Date | null;
  createdAt!: Date;
  updatedAt!: Date;
  author!: PersonDto | null;
  category!: CategoryDto | null;
  tags!: ContentTagDto[];
}

export class ContentItemDto extends ContentBaseDto {
  community!: CommunityTagDto | null;
}

export class ContentItemFullDto extends ContentItemDto {
  content!: string;
}

export class ContentListDto extends PaginatedDto {
  items!: ContentItemDto[];
}

/** Матеріал в адмінці чи кабінеті автора: тег спільноти видно, навіть якщо її приховано. */
export class ManagedContentItemDto extends ContentBaseDto {
  community!: ContentCommunityDto | null;
}

export class ManagedContentDto extends ManagedContentItemDto {
  content!: string;
}

export class ManagedContentListDto extends PaginatedDto {
  items!: ManagedContentItemDto[];
}
