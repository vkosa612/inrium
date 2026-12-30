import { IsSafeImageUrl } from '../../../common/validators/safe-image-url.validator';
import { CoverFocusDto } from '../../../common/dto/cover-focus.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GamePriceUnit, GameStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { GAME_CURRENCIES } from '../game-payment';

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional({ default: 'Europe/Kyiv' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  gameSystemId?: string;

  @ApiPropertyOptional({ description: 'Cover image URL (/uploads/... or https://)' })
  @IsOptional()
  @IsString()
  @IsSafeImageUrl()
  coverImageUrl?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPaid?: boolean;

  @ApiPropertyOptional({ description: 'Вартість у мінімальних одиницях валюти (копійки/центи)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  priceMinor?: number;

  @ApiPropertyOptional({ enum: GAME_CURRENCIES })
  @IsOptional()
  @IsIn(GAME_CURRENCIES)
  currency?: string;

  @ApiPropertyOptional({ enum: GamePriceUnit })
  @IsOptional()
  @IsEnum(GamePriceUnit)
  priceUnit?: GamePriceUnit;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  beginnerFriendly?: boolean;
}
