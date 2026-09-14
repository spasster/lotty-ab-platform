import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Min, Max } from 'class-validator';

export class UpdateTrafficDto {
  @ApiProperty({
    example: 50,
    minimum: 0,
    maximum: 100,
    description: 'Доля трафика на эксперимент (0–100%)',
  })
  @IsNumber()
  @Min(0)
  @Max(100)
  trafficAllocation: number;
}
