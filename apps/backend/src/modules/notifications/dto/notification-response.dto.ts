import { ApiProperty } from '@nestjs/swagger';
import { CommunityEventType, GameEventType } from '@prisma/client';
import { PageDto } from '../../../common/dto/responses.dto';

export class NotificationDto {
  id!: string;
  @ApiProperty({ enum: { ...GameEventType, ...CommunityEventType } })
  type!: GameEventType | CommunityEventType;
  /** Заповнено в сповіщеннях про ігри. */
  gameTitle!: string | null;
  /** Заповнено в сповіщеннях про спільноти. */
  communityName!: string | null;
  /** Гра або стаття, з якої зняли тег спільноти. */
  itemTitle!: string | null;
  playerName!: string | null;
  previousStartsAt!: string | null;
  startsAt!: string | null;
  /** Причина відмови, виключення чи скасування, якщо майстер її вказав. */
  reason!: string | null;
  url!: string;
  readAt!: Date | null;
  createdAt!: Date;
}

export class NotificationListDto extends PageDto {
  items!: NotificationDto[];
}
