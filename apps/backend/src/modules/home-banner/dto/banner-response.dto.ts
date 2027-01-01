import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import type { BannerDocument } from '../banner-document';

// Будову документа банера описує `banner-document.ts`; в описі API це довільний об'єкт.
const DOCUMENT = { type: 'object', additionalProperties: true, description: 'Документ банера documentVersion 1' } as const;

export class BannerSlideDto {
  id!: string;
  sortOrder!: number;
  @ApiProperty(DOCUMENT)
  document!: BannerDocument;
}

export class AdminBannerSlideDto {
  id!: string;
  sortOrder!: number;
  visible!: boolean;
  @ApiProperty(DOCUMENT)
  draftDocument!: Prisma.JsonValue;
  /** null, якщо слайд ще не публікували. */
  @ApiProperty({ ...DOCUMENT, nullable: true })
  publishedDocument!: Prisma.JsonValue;
  publishedAt!: Date | null;
  updatedAt!: Date;
}

export class SavedBannerSlideDto extends AdminBannerSlideDto {
  createdAt!: Date;
}

export class BannerSlideDeletedDto {
  deleted!: boolean;
}
