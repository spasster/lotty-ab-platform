import {
  Controller,
  Get,
  Post,
  Body,
  Param,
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
} from '@nestjs/swagger';
import { MetricsService } from './metrics.service';
import { MetricPresetsService } from './metric-presets.service';
import { CreateMetricDto } from './dto/create-metric.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';

@ApiTags('Metrics')
@ApiBearerAuth('JWT-auth')
@Controller('api/metrics')
@UseGuards(JwtAuthGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class MetricsController {
  constructor(
    private readonly metricsService: MetricsService,
    private readonly metricPresetsService: MetricPresetsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Создать метрику',
    description:
      'Создать пользовательскую метрику для экспериментов (ratio, count и др.). Указываются события, агрегация, опционально guardrail-настройки.',
  })
  @ApiResponse({ status: 201, description: 'Метрика создана' })
  @ApiResponse({
    status: 400,
    description: 'Некорректные данные или ключ уже существует',
  })
  create(@Body() dto: CreateMetricDto) {
    return this.metricsService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Список метрик',
    description: 'Получить все метрики (включая системные).',
  })
  @ApiResponse({ status: 200, description: 'Массив метрик' })
  findAll() {
    return this.metricsService.findAll();
  }

  @Get('core')
  @ApiOperation({
    summary: 'Системные метрики',
    description: 'Метрики с isCoreMetric: true.',
  })
  @ApiResponse({ status: 200, description: 'Массив core-метрик' })
  getCoreMetrics() {
    return this.metricsService.getCoreMetrics();
  }

  @Get('guardrails')
  @ApiOperation({
    summary: 'Guardrail-метрики',
    description:
      'Метрики, пригодные для использования как guardrails в экспериментах.',
  })
  @ApiResponse({ status: 200, description: 'Массив метрик' })
  getGuardrailMetrics() {
    return this.metricsService.getGuardrailMetrics();
  }

  @Get('by-category/:category')
  @ApiOperation({
    summary: 'Метрики по категории',
    description: 'Фильтр метрик по полю category.',
  })
  @ApiParam({
    name: 'category',
    example: 'engagement',
    description: 'Категория',
  })
  @ApiResponse({ status: 200, description: 'Массив метрик' })
  getByCategory(@Param('category') category: string) {
    return this.metricsService.getByCategory(category);
  }

  @Get('presets')
  @ApiOperation({
    summary: 'Пресеты метрик',
    description:
      'Готовые наборы метрик для быстрого выбора в эксперименте (ecommerce, engagement и др.).',
  })
  @ApiResponse({ status: 200, description: 'Массив пресетов' })
  getPresets() {
    return this.metricPresetsService.findAll();
  }

  @Get('presets/:key')
  @ApiOperation({
    summary: 'Пресет по ключу',
    description: 'Получить пресет метрик по ключу.',
  })
  @ApiParam({ name: 'key', example: 'ecommerce', description: 'Ключ пресета' })
  @ApiResponse({ status: 200, description: 'Объект пресета' })
  @ApiResponse({ status: 404, description: 'Пресет не найден' })
  getPreset(@Param('key') key: string) {
    return this.metricPresetsService.findByKey(key);
  }
}
