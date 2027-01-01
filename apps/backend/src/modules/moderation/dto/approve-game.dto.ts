import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';

export class ApproveGameDto {
  @ApiProperty({ description: 'updatedAt гри, яку бачив модератор: змінену відтоді гру схвалити не можна' })
  @IsISO8601({ strict: true })
  updatedAt!: string;
}
