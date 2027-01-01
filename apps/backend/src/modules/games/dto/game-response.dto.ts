import { GameApplicationStatus, GameEventActorRole, GameEventType, GameReviewStatus, GameStatus } from '@prisma/client';
import { CommunityTagDto, CoverFrameDto, PaginatedDto, PersonDto, PersonNameDto } from '../../../common/dto/responses.dto';
import { UploadedImageDto } from '../../uploads/dto/uploaded-image.dto';

export class GameSystemRefDto {
  id!: string;
  slug!: string;
  title!: string;
}

export class GameBaseDto extends CoverFrameDto {
  id!: string;
  slug!: string;
  title!: string;
  description!: string;
  coverImageUrl!: string | null;
  status!: GameStatus;
  maxPlayers!: number | null;
  startsAt!: Date | null;
  createdAt!: Date;
  updatedAt!: Date;
  master!: PersonDto;
  gameSystem!: GameSystemRefDto | null;
}

/** Гра на головній. */
export class GameCardDto extends GameBaseDto {
  approvedCount!: number;
  /** Імена підтверджених гравців. */
  approvedPlayers!: string[];
}

export class GameListItemDto extends GameCardDto {
  community!: CommunityTagDto | null;
}

export class GameListDto extends PaginatedDto {
  items!: GameListItemDto[];
}

export class GameParticipantDto extends PersonDto {
  /** Акаунт видалено або заблоковано: публічного профілю немає, посилання не показуємо. */
  noProfile!: boolean;
}

export class GamePlayerDto {
  id!: string;
  status!: GameApplicationStatus;
  user!: GameParticipantDto;
}

export class GameDetailDto extends GameBaseDto {
  declare master: GameParticipantDto;
  community!: CommunityTagDto | null;
  approvedCount!: number;
  applications!: GamePlayerDto[];
}

/** Гра разом зі станом перевірки модератором; його видно лише майстру та адмінам. */
export class OwnGameDto extends GameBaseDto {
  reviewStatus!: GameReviewStatus | null;
  reviewReason!: string | null;
  removedAt!: Date | null;
  removedReason!: string | null;
}

export class CreatedGameDto extends OwnGameDto {
  approvedCount!: number;
  approvedPlayers!: string[];
}

export class MyGameDto extends OwnGameDto {
  approvedCount!: number;
  applicationCount!: number;
  pendingApplicationCount!: number;
}

export class AdminGameListDto extends PaginatedDto {
  items!: MyGameDto[];
}

export class GameCommunityDto {
  id!: string;
  name!: string;
}

export class ManagedGameDto extends OwnGameDto {
  approvedCount!: number;
  applicationCount!: number;
  community!: GameCommunityDto | null;
}

export class GameCoverResponseDto extends GameBaseDto {
  approvedCount!: number;
  upload!: UploadedImageDto;
}

export class PublishingDto {
  /** Нові ігри спершу перевіряє модератор. */
  needsReview!: boolean;
  conducted!: number;
  required!: number;
}

export class CancelledGameStateDto {
  id!: string;
  status!: GameStatus;
}

export class ApplicationEventDto {
  id!: string;
  type!: GameEventType;
  actorRole!: GameEventActorRole;
  note!: string | null;
  createdAt!: Date;
}

/** Заявка, як її бачить гравець на сторінці гри. */
export class ApplicationDto {
  id!: string;
  status!: GameApplicationStatus;
  message!: string | null;
  createdAt!: Date;
}

export class MyGameApplicationResponseDto {
  application!: ApplicationDto | null;
}

/** Заявка в списку майстра. */
export class GameApplicationDto extends ApplicationDto {
  updatedAt!: Date;
  events!: ApplicationEventDto[];
  user!: GameParticipantDto;
}

export class GameSeatsDto {
  status!: GameStatus;
  approvedCount!: number;
  maxPlayers!: number | null;
}

/** Заявка після рішення майстра або гравця. */
export class DecidedApplicationDto extends ApplicationDto {
  updatedAt!: Date;
  user!: PersonDto;
  /** Стан набору після рішення; немає, якщо набір не змінився. */
  game?: GameSeatsDto;
}

export class AppliedGameDto {
  id!: string;
  slug!: string;
  title!: string;
  status!: GameStatus;
  startsAt!: Date | null;
  master!: PersonNameDto;
  /** Причина скасування, якщо майстер її вказав. */
  cancelReason!: string | null;
  /** false, якщо публічної сторінки гри немає. */
  hasPage!: boolean;
}

export class MyApplicationDto extends ApplicationDto {
  updatedAt!: Date;
  events!: ApplicationEventDto[];
  game!: AppliedGameDto;
}
