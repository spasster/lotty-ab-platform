import {
  Controller,
  Post,
  Body,
  UsePipes,
  ValidationPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { DecisionsService } from './decisions.service';
import { DecideRequestDto } from './dto/decide-request.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';

/**
 * Decision API: возвращает значения флагов для субъекта с учётом экспериментов и таргетинга.
 *
 * // Тест Decision API:
 * // 1. Создать флаг: POST /api/flags
 * //    { "key": "button_color", "type": "string", "defaultValue": "green" }
 * //
 * // 2. Создать эксперимент: POST /api/experiments
 * //    {
 * //      "name": "Red Button Test",
 * //      "flagKey": "button_color",
 * //      "trafficAllocation": 50,
 * //      "variants": [
 * //        { "name": "A", "value": "green", "weight": 25, "isControl": true },
 * //        { "name": "B", "value": "red", "weight": 25 }
 * //      ]
 * //    }
 * //
 * // 3. Одобрить и запустить: POST /api/experiments/{id}/start
 * //
 * // 4. Запросить решение: POST /api/decide
 * //    {
 * //      "subjectId": "user_123",
 * //      "attributes": { "country": "RU", "platform": "ios" },
 * //      "flagKeys": ["button_color"]
 * //    }
 * //
 * // Ожидается: 50% юзеров получат "red", 50% получат "green" (default)
 */
@ApiTags('Decisions')
@ApiBearerAuth('JWT-auth')
@Controller('api/decide')
@UseGuards(JwtAuthGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class DecisionsController {
  constructor(private readonly decisionsService: DecisionsService) {}

  @Post()
  @ApiOperation({
    summary: 'Получить значения флагов',
    description:
      'Возвращает значения указанных флагов для субъекта (subjectId) с учётом активных экспериментов и таргетинга. Атрибуты (attributes) используются для правил таргетинга и сегментации. Используется продуктом для получения варианта в рантайме.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Объект с ключами флагов и значениями (decisions), плюс assignmentId при участии в эксперименте',
  })
  @ApiResponse({ status: 400, description: 'Некорректное тело запроса' })
  async decide(@Body() request: DecideRequestDto) {
    return this.decisionsService.decide(request);
  }
}
