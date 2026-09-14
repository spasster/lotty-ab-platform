import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  ValidateNested,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateVariantDto, ExperimentMetricDto } from './create-experiment.dto';

export class UpdateExperimentDto {
  @ApiPropertyOptional({
    example: 'Updated Button Test',
    description: 'Название эксперимента',
  })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({
    example: 'Обновлённое описание',
    description: 'Описание эксперимента',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'Гипотеза (для learning при complete)',
  })
  @IsString()
  @IsOptional()
  hypothesis?: string;

  @ApiPropertyOptional({
    description: 'Теги (для learning при complete)',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({ description: 'Краткое описание таргетинга' })
  @IsString()
  @IsOptional()
  targetingSummary?: string;

  @ApiPropertyOptional({ description: 'Платформы' })
  @IsString()
  @IsOptional()
  platforms?: string;

  @ApiPropertyOptional({ description: 'Страны' })
  @IsString()
  @IsOptional()
  countries?: string;

  @ApiPropertyOptional({ description: 'Заметки' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ description: 'Ссылка на отчёт' })
  @IsString()
  @IsOptional()
  reportUrl?: string;

  @ApiPropertyOptional({ description: 'Ссылка на тикет' })
  @IsString()
  @IsOptional()
  ticketUrl?: string;

  @ApiPropertyOptional({
    example: 60,
    minimum: 0,
    maximum: 100,
    description: 'Доля трафика (%)',
  })
  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  trafficAllocation?: number;

  @ApiPropertyOptional({
    example: 'country IN ["RU", "KZ"] AND platform == "ios"',
    description: 'Правило таргетинга (строка DSL)',
  })
  @IsString()
  @IsOptional()
  targetingExpression?: string;

  @ApiPropertyOptional({
    type: [CreateVariantDto],
    description:
      'Полная замена вариантов (должны пройти валидацию: один контрольный, сумма весов = trafficAllocation)',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  @IsOptional()
  variants?: CreateVariantDto[];

  @ApiPropertyOptional({
    type: [ExperimentMetricDto],
    description: 'Полная замена метрик эксперимента',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExperimentMetricDto)
  @IsOptional()
  metrics?: ExperimentMetricDto[];
}
