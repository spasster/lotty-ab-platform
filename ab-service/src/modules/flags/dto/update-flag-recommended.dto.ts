import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { RecommendedMetricItemDto } from './create-flag.dto';

export class UpdateFlagRecommendedDto {
  @ApiPropertyOptional({
    type: [RecommendedMetricItemDto],
    description:
      'Список рекомендованных метрик для экспериментов с этим флагом',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecommendedMetricItemDto)
  @IsOptional()
  recommendedMetrics?: RecommendedMetricItemDto[];
}
