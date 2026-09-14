import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty } from 'class-validator';

export class UpdateFlagDefaultDto {
  @ApiProperty({
    example: 'blue',
    description: 'Новое значение флага по умолчанию',
  })
  @IsNotEmpty()
  defaultValue: string | number | boolean;
}
