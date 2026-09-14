import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsArray,
  IsUrl,
  MaxLength,
} from 'class-validator';

export class UpdateLearningDto {
  @ApiPropertyOptional({
    description: 'Гипотеза: что хотели улучшить и почему',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  hypothesis?: string;

  @ApiPropertyOptional({
    description: 'Основная метрика успеха (ключ из каталога метрик)',
  })
  @IsOptional()
  @IsString()
  primaryMetricKey?: string;

  @ApiPropertyOptional({
    description: 'Теги / продуктовая зона',
    example: ['checkout', 'ui'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Краткое описание таргетинга',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  targetingSummary?: string;

  @ApiPropertyOptional({
    description: 'Платформы (если критично)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  platforms?: string;

  @ApiPropertyOptional({
    description: 'Страны (если критично)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  countries?: string;

  @ApiPropertyOptional({
    description: 'Ссылка на отчёт/дашборд',
  })
  @IsOptional()
  @IsString()
  @IsUrl()
  reportUrl?: string;

  @ApiPropertyOptional({
    description: 'Ссылка на тикет/PRD',
  })
  @IsOptional()
  @IsString()
  @IsUrl()
  ticketUrl?: string;

  @ApiPropertyOptional({
    description: 'Заметки: короткие инсайты "почему так вышло"',
  })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}
