import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

/** Обов'язкова причина рішення адміна чи модератора; її бачить людина, якої воно стосується. */
export class RequiredReasonDto {
  @ApiProperty({ minLength: 3, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3, { message: 'Вкажіть причину' })
  @MaxLength(500)
  reason!: string;
}
