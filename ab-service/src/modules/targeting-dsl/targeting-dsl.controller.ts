import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { TargetingDslService } from './targeting-dsl.service';
import type { ValidationResult } from './types/validation-error';

class ValidateExpressionDto {
  expression: string;
}

@ApiTags('Targeting DSL')
@ApiBearerAuth('JWT-auth')
@Controller('api/targeting')
export class TargetingDslController {
  constructor(private readonly dslService: TargetingDslService) {}

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Валидировать выражение таргетинга',
    description:
      'Проверяет синтаксис и семантику DSL-строки таргетинга. Возвращает нормализованное выражение при успехе или массив ошибок с позициями.',
  })
  @ApiResponse({ status: 200, description: 'Результат валидации' })
  validate(@Body() dto: ValidateExpressionDto): ValidationResult {
    return this.dslService.validate(dto.expression);
  }
}
