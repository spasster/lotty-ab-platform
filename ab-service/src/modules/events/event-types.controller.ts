import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UsePipes,
  ValidationPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { EventsService } from './events.service';
import { CreateEventTypeDto } from './dto/create-event-type.dto';
import { UpdateEventTypeDto } from './dto/update-event-type.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('Event Types')
@ApiBearerAuth('JWT-auth')
@Controller('api/event-types')
@UseGuards(JwtAuthGuard, RolesGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class EventTypesController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @Roles('admin')
  @ApiOperation({
    summary: 'Создать тип события',
    description:
      'Создать новый тип события в каталоге. Только admin. Ключ должен быть уникальным.',
  })
  @ApiResponse({ status: 201, description: 'Тип события создан' })
  @ApiResponse({ status: 400, description: 'Некорректные данные' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({
    status: 409,
    description: 'Тип с таким ключом уже существует',
  })
  async create(@Body() dto: CreateEventTypeDto) {
    return this.eventsService.createEventType(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Список типов событий',
    description: 'Получить все типы событий. Можно фильтровать по статусу.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['active', 'archived'],
    description: 'Фильтр по статусу',
  })
  @ApiResponse({ status: 200, description: 'Массив типов событий' })
  async findAll(@Query('status') status?: string) {
    return this.eventsService.findAllEventTypes(status);
  }

  @Get(':key')
  @ApiOperation({
    summary: 'Тип события по ключу',
    description: 'Получить детали типа события по его ключу.',
  })
  @ApiParam({
    name: 'key',
    example: 'impression',
    description: 'Ключ типа события',
  })
  @ApiResponse({ status: 200, description: 'Объект типа события' })
  @ApiResponse({ status: 404, description: 'Тип события не найден' })
  async findOne(@Param('key') key: string) {
    return this.eventsService.findEventTypeByKey(key);
  }

  @Patch(':key')
  @Roles('admin')
  @ApiOperation({
    summary: 'Обновить тип события',
    description:
      'Изменить name, description, requiredFields или requiresExposure. Только admin.',
  })
  @ApiParam({ name: 'key', example: 'click', description: 'Ключ типа события' })
  @ApiResponse({ status: 200, description: 'Тип события обновлён' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Тип события не найден' })
  async update(@Param('key') key: string, @Body() dto: UpdateEventTypeDto) {
    return this.eventsService.updateEventType(key, dto);
  }

  @Post(':key/archive')
  @Roles('admin')
  @ApiOperation({
    summary: 'Архивировать тип события',
    description:
      'Перевести тип события в архив. После этого события данного типа не будут приниматься. Только admin.',
  })
  @ApiParam({
    name: 'key',
    example: 'old_event',
    description: 'Ключ типа события',
  })
  @ApiResponse({ status: 200, description: 'Тип события архивирован' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Тип события не найден' })
  async archive(@Param('key') key: string) {
    return this.eventsService.archiveEventType(key);
  }
}
