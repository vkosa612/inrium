import { ApiProperty } from '@nestjs/swagger';
import { GameReviewStatus, GameStatus, Prisma, ReportReason, ReportStatus, ReportTarget, UserStatus } from '@prisma/client';
import { PageDto, PersonDto, PersonNameDto } from '../../../common/dto/responses.dto';
import { GameSystemRefDto } from '../../games/dto/game-response.dto';

export class ModerationSummaryDto {
  games!: number;
  reports!: number;
  communities!: number;
}

export class ReviewGameDto {
  id!: string;
  slug!: string;
  title!: string;
  description!: string;
  coverImageUrl!: string | null;
  status!: GameStatus;
  reviewStatus!: GameReviewStatus | null;
  changedAfterReview!: boolean;
  maxPlayers!: number | null;
  startsAt!: Date | null;
  updatedAt!: Date;
  master!: PersonDto;
  gameSystem!: GameSystemRefDto | null;
  conductedGames!: number;
}

export class ReviewGameListDto extends PageDto {
  limit!: number;
  items!: ReviewGameDto[];
}

export class CreatedReportDto {
  id!: string;
  status!: ReportStatus;
  createdAt!: Date;
}

export class ReportOwnerDto extends PersonNameDto {
  status!: UserStatus;
}

export class ReportedStateDto {
  title!: string;
  text!: string;
  isPublic!: boolean;
  url!: string;
}

export class ReportDto {
  id!: string;
  reason!: ReportReason;
  comment!: string | null;
  /** Вигляд об'єкта на момент скарги. */
  @ApiProperty({
    type: 'object',
    nullable: true,
    properties: { title: { type: 'string' }, text: { type: 'string' } },
    required: ['title', 'text'],
    selfRequired: true,
    additionalProperties: true,
  })
  snapshot!: Prisma.JsonValue;
  createdAt!: Date;
  reporter!: PersonNameDto;
}

export class ReportGroupDto {
  targetType!: ReportTarget;
  targetId!: string;
  owner!: ReportOwnerDto | null;
  /** Який вигляд об'єкт має зараз; null, якщо його вже стерли. */
  current!: ReportedStateDto | null;
  reports!: ReportDto[];
}

export class ReportGroupListDto extends PageDto {
  limit!: number;
  items!: ReportGroupDto[];
}
