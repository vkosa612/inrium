import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CoverFocusDto } from '../../../common/dto/cover-focus.dto';

export const COMMUNITY_DESCRIPTION_MAX = 5000;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Те, що адмін спільноти змінює сам: опис і кадр обкладинки. Файл обкладинки йде окремим запитом. */
export class CommunityPageDto extends CoverFocusDto {
  @ApiProperty({ minLength: 10, maxLength: COMMUNITY_DESCRIPTION_MAX })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Опис має містити щонайменше 10 символів' })
  @MaxLength(COMMUNITY_DESCRIPTION_MAX, { message: `Опис не може бути довшим за ${COMMUNITY_DESCRIPTION_MAX} символів` })
  description!: string;

  @ApiPropertyOptional({ enum: [''], description: 'Порожній рядок прибирає обкладинку; нову завантажують окремо' })
  @IsOptional()
  @IsIn([''])
  coverImageUrl?: '';
}

/** Нова спільнота від користувача. Адреса створюється з назви. */
export class CommunityProposalDto extends CommunityPageDto {
  @ApiProperty({ minLength: 2, maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Назва має містити щонайменше 2 символи' })
  @MaxLength(120)
  name!: string;
}
