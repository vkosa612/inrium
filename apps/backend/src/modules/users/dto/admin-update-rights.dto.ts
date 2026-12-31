import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, ValidateIf } from 'class-validator';

/** Права, які адмін додає до будь-якої ролі. null відхиляється, щоб не сплутати його з «не змінювати». */
export class AdminUpdateRightsDto {
  @ApiPropertyOptional({ description: 'Перевіряє ігри та скарги' })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isModerator?: boolean;

  @ApiPropertyOptional({ description: 'Пише статті в блог' })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isAuthor?: boolean;
}
