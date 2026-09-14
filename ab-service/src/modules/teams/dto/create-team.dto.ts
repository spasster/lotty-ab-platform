import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsNumber, Min } from 'class-validator';

export class CreateTeamDto {
  @ApiProperty({ example: 'Product Team', description: 'Название команды' })
  @IsString()
  name: string;

  @ApiPropertyOptional({
    example: 'Команда продукта',
    description: 'Описание команды',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: ['507f1f77bcf86cd799439011'],
    description:
      'ID пользователей с ролью approver для одобрения экспериментов',
  })
  @IsArray()
  @IsString({ each: true })
  approverIds: string[];

  @ApiProperty({
    example: 1,
    minimum: 1,
    description: 'Минимальное число одобрений для запуска эксперимента',
  })
  @IsNumber()
  @Min(1)
  minApprovals: number;

  @ApiPropertyOptional({
    example: ['507f1f77bcf86cd799439012'],
    description: 'ID пользователей с ролью experimenter (члены команды)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  memberIds?: string[];
}
