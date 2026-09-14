import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, IsDateString } from 'class-validator';
import { LEARNING_RESULT_VALUES } from '../schemas/experiment-learning.schema';

export class QueryLearningsDto {
  @ApiPropertyOptional({
    description:
      'Полнотекстовый поиск по гипотезе, заметкам, названию эксперимента, тегам',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Фильтр по ключу флага',
  })
  @IsOptional()
  @IsString()
  flagKey?: string;

  @ApiPropertyOptional({
    description: 'Фильтр по владельцу (ownerId)',
  })
  @IsOptional()
  @IsString()
  ownerId?: string;

  @ApiPropertyOptional({
    enum: LEARNING_RESULT_VALUES,
    description: 'Фильтр по результату',
  })
  @IsOptional()
  @IsEnum(LEARNING_RESULT_VALUES)
  result?: string;

  @ApiPropertyOptional({
    description: 'Фильтр по основной метрике',
  })
  @IsOptional()
  @IsString()
  primaryMetricKey?: string;

  @ApiPropertyOptional({
    description: 'Начало периода (по updatedAt), ISO date',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    description: 'Конец периода (по updatedAt), ISO date',
  })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    description: 'Фильтр по платформам (подстрока в context.platforms)',
  })
  @IsOptional()
  @IsString()
  platforms?: string;

  @ApiPropertyOptional({
    description: 'Фильтр по странам (подстрока в context.countries)',
  })
  @IsOptional()
  @IsString()
  countries?: string;
}
