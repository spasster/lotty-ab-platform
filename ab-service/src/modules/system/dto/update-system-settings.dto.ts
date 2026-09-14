import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsBoolean, IsOptional, Min } from 'class-validator';

export class UpdateUserProtectionDto {
  @ApiPropertyOptional({
    example: 3,
    minimum: 1,
    description:
      'Максимальное количество одновременных экспериментов для одного субъекта',
  })
  @IsNumber()
  @Min(1)
  @IsOptional()
  maxConcurrentExperiments?: number;

  @ApiPropertyOptional({
    example: 5,
    minimum: 1,
    description:
      'После скольких зачислений активируется cooldown (за период cooldownWindowDays)',
  })
  @IsNumber()
  @Min(1)
  @IsOptional()
  cooldownTrigger?: number;

  @ApiPropertyOptional({
    example: 30,
    minimum: 1,
    description: 'Окно подсчёта зачислений для cooldown (дней)',
  })
  @IsNumber()
  @Min(1)
  @IsOptional()
  cooldownWindowDays?: number;

  @ApiPropertyOptional({
    example: 7,
    minimum: 1,
    description: 'Длительность периода отдыха (cooldown) в днях',
  })
  @IsNumber()
  @Min(1)
  @IsOptional()
  cooldownDurationDays?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Включить/выключить механизм защиты',
  })
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;
}
