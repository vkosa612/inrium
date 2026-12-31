import { ApiProperty } from '@nestjs/swagger';
import { ReportTarget } from '@prisma/client';
import { IsBoolean, IsEnum, IsString, MaxLength, MinLength } from 'class-validator';

/** Рішення одразу за всіма відкритими скаргами на один об'єкт. */
export class ResolveReportsDto {
  @ApiProperty({ enum: ReportTarget })
  @IsEnum(ReportTarget)
  targetType!: ReportTarget;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  targetId!: string;

  @ApiProperty({ description: 'true — порушення є, false — скаргу відхилено' })
  @IsBoolean()
  accepted!: boolean;
}
