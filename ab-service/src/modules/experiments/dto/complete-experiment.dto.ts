import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsEnum } from 'class-validator';

export const COMPLETION_DECISIONS = [
  'rollout_winner',
  'rollback',
  'no_effect',
] as const;
export type CompletionDecision = (typeof COMPLETION_DECISIONS)[number];

export class CompleteExperimentDto {
  @ApiProperty({
    enum: COMPLETION_DECISIONS,
    example: 'rollout_winner',
    description:
      'Решение по итогам эксперимента: раскатить победителя, откатиться или без эффекта',
  })
  @IsEnum(COMPLETION_DECISIONS)
  decision: CompletionDecision;

  @ApiProperty({
    example: 'Вариант B показал рост CTR на 12% без деградации guardrails',
    description: 'Обязательный комментарий с обоснованием решения',
  })
  @IsString()
  @IsNotEmpty()
  comment: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439011',
    description:
      'ID варианта-победителя (обязателен при decision = rollout_winner)',
  })
  @IsString()
  @IsOptional()
  winnerVariantId?: string;
}
