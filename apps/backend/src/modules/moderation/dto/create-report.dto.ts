import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReportReason, ReportTarget } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class CreateReportDto {
  @ApiProperty({ enum: ReportTarget })
  @IsEnum(ReportTarget)
  targetType!: ReportTarget;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  targetId!: string;

  @ApiProperty({ enum: ReportReason })
  @IsEnum(ReportReason)
  reason!: ReportReason;

  @ApiPropertyOptional({ maxLength: 1000, description: "Обов'язковий для причини OTHER" })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @ValidateIf((dto: CreateReportDto) => dto.reason === ReportReason.OTHER || dto.comment !== undefined)
  @IsString({ message: 'Опишіть, що не так' })
  @MaxLength(1000)
  comment?: string;
}
