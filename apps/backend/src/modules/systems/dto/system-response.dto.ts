import { ContentStatus } from '@prisma/client';
import { CoverFrameDto, PaginatedDto } from '../../../common/dto/responses.dto';

/** Система на головній. */
export class SystemCardDto extends CoverFrameDto {
  id!: string;
  slug!: string;
  title!: string;
  shortDescription!: string | null;
  complexity!: string | null;
  genre!: string | null;
  tags!: string[];
  imageUrl!: string | null;
  publishedAt!: Date | null;
}

export class SystemDto extends SystemCardDto {
  status!: ContentStatus;
  createdAt!: Date;
  updatedAt!: Date;
}

export class SystemFullDto extends SystemDto {
  description!: string;
}

export class SystemListDto extends PaginatedDto {
  items!: SystemDto[];
}
