import { ApiProperty, type ApiPropertyOptions } from '@nestjs/swagger';
import { AdminActionTarget, AdminActionType, Prisma, UserStatus } from '@prisma/client';
import { PageDto } from '../../../common/dto/responses.dto';

const ACTION_DATA: ApiPropertyOptions = {
  type: 'object',
  nullable: true,
  additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }], nullable: true },
};

export class ActionActorDto {
  id!: string;
  email!: string;
  displayName!: string;
  status!: UserStatus;
}

export class ActionTargetDto {
  type!: AdminActionTarget;
  id!: string;
  name!: string | null;
}

export class AdminActionDto {
  id!: string;
  type!: AdminActionType;
  /** null — серверна команда. */
  actor!: ActionActorDto | null;
  target!: ActionTargetDto;
  reason!: string | null;
  @ApiProperty(ACTION_DATA)
  before!: Prisma.JsonValue;
  @ApiProperty(ACTION_DATA)
  after!: Prisma.JsonValue;
  createdAt!: Date;
}

export class AdminActionListDto extends PageDto {
  limit!: number;
  items!: AdminActionDto[];
}
