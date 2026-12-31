import { IsSafeImageUrl } from '../../../common/validators/safe-image-url.validator';
import { CoverFocusDto } from '../../../common/dto/cover-focus.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GameStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreateGameDto extends CoverFocusDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiProperty()
  @IsString()
  @MinLength(10)
  description!: string;

  @ApiPropertyOptional({ enum: GameStatus, default: GameStatus.DRAFT })
  @IsOptional()
  @IsEnum(GameStatus)
  status?: GameStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  maxPlayers?: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'Момент із часовим поясом; null прибирає дату' })
  @IsOptional()
  @IsDateString()
  @Matches(/T.+(Z|[+-]\d{2}:\d{2})$/i, { message: 'startsAt: вкажіть часовий пояс (Z або ±ГГ:ХХ)' })
  startsAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  gameSystemId?: string;

  @ApiPropertyOptional({ description: 'Спільнота, у якій майстер є учасником; порожній рядок знімає тег' })
  @IsOptional()
  @IsString()
  communityId?: string;

  @ApiPropertyOptional({ description: 'Cover image URL (/uploads/... or https://)' })
  @IsOptional()
  @IsString()
  @IsSafeImageUrl()
  coverImageUrl?: string;
}
