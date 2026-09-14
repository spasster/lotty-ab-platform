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
import { EventsService } from './events.service';
import { CreateEventsBatchDto } from './dto/create-events-batch.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';

/**
 * Events API: приём событий от продукта (батч).
 *
 * // Отправка событий:
 * // POST /api/events/batch
 * // {
 * //   "events": [
 * //     {
 * //       "eventId": "evt_001",
 * //       "decisionId": "dec_abc123",
 * //       "eventType": "impression",
 * //       "timestamp": "2024-02-12T10:00:00Z"
 * //     },
 * //     {
 * //       "eventId": "evt_002",
 * //       "decisionId": "dec_abc123",
 * //       "eventType": "click",
 * //       "timestamp": "2024-02-12T10:00:05Z",
 * //       "properties": { "element_id": "main_cta" }
 * //     }
 * //   ]
 * // }
 * //
 * // Ожидается:
 * // { "accepted": 2, "duplicates": 0, "rejected": 0, "errors": [] }
 */
@ApiTags('Events')
@ApiBearerAuth('JWT-auth')
@Controller('api/events')
@UseGuards(JwtAuthGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post('batch')
  @ApiOperation({
    summary: 'Отправить батч событий',
    description:
      'Принять батч событий от продукта: impression, click и др. Каждое событие привязывается к decisionId из ответа /api/decide. Возвращает счётчики принятых, дубликатов и ошибок.',
  })
  @ApiResponse({
    status: 200,
    description: 'Результат: accepted, duplicates, rejected, errors',
  })
  @ApiResponse({ status: 400, description: 'Некорректное тело запроса' })
  async createBatch(@Body() dto: CreateEventsBatchDto) {
    return this.eventsService.createBatch(dto.events);
  }
}
