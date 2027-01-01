import { ContentType } from '@prisma/client';
import { CoverFrameDto, PersonNameDto } from '../../../common/dto/responses.dto';
import { CommunityCardDto } from '../../communities/dto/community-response.dto';
import { CategoryDto } from '../../content/dto/content-response.dto';
import { GameCardDto } from '../../games/dto/game-response.dto';
import { SystemCardDto } from '../../systems/dto/system-response.dto';

export class HomeContentDto extends CoverFrameDto {
  id!: string;
  slug!: string;
  type!: ContentType;
  title!: string;
  excerpt!: string | null;
  coverImageUrl!: string | null;
  isFeatured!: boolean;
  publishedAt!: Date | null;
  createdAt!: Date;
  author!: PersonNameDto | null;
  category!: CategoryDto | null;
}

export class HelpCardDto {
  id!: string;
  slug!: string;
  title!: string;
  excerpt!: string | null;
  publishedAt!: Date | null;
  createdAt!: Date;
  category!: CategoryDto | null;
}

export class HomeStatsDto {
  news!: number;
  articles!: number;
  systems!: number;
  help!: number;
  games!: number;
  communities!: number;
}

export class HomeDto {
  featured!: HomeContentDto[];
  latestNews!: HomeContentDto[];
  latestArticles!: HomeContentDto[];
  systems!: SystemCardDto[];
  helpItems!: HelpCardDto[];
  games!: GameCardDto[];
  communities!: CommunityCardDto[];
  stats!: HomeStatsDto;
}

export class SearchResultDto {
  id!: string;
  type!: 'content' | 'help' | 'system';
  subtype!: string | null;
  title!: string;
  slug!: string;
  excerpt!: string | null;
  url!: string;
  updatedAt!: string;
}

export class SearchResponseDto {
  results!: SearchResultDto[];
  total!: number;
  query!: string;
}

export class SitemapEntryDto {
  slug!: string;
  updatedAt!: string;
}

export class SitemapDto {
  content!: SitemapEntryDto[];
  help!: SitemapEntryDto[];
  systems!: SitemapEntryDto[];
  games!: SitemapEntryDto[];
  communities!: SitemapEntryDto[];
}
