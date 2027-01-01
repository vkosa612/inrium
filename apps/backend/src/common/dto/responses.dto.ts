/** Спільні частини відповідей API. З цих класів будується опис API, а з нього — типи сайту. */

export class MessageDto {
  message!: string;
}

export class CountDto {
  count!: number;
}

export class PageDto {
  total!: number;
  page!: number;
  totalPages!: number;
}

export class PaginatedDto extends PageDto {
  limit!: number;
  hasNextPage!: boolean;
  hasPrevPage!: boolean;
}

export class CoverFrameDto {
  coverPositionX!: number;
  coverPositionY!: number;
  coverScale!: number;
}

/** Людина, яку видно іншим. */
export class PersonDto {
  id!: string;
  displayName!: string;
  avatarUrl!: string | null;
}

export class PersonNameDto {
  id!: string;
  displayName!: string;
}

/** Тег спільноти на грі або статті. */
export class CommunityTagDto {
  id!: string;
  slug!: string;
  name!: string;
}
