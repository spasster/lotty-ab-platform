import {
  Controller,
  Get,
  Post,
  Patch,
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
import { FlagsService } from './flags.service';
import { CreateFlagDto } from './dto/create-flag.dto';
import { UpdateFlagDefaultDto } from './dto/update-flag-default.dto';
import { UpdateFlagRecommendedDto } from './dto/update-flag-recommended.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';

@ApiTags('Flags')
@ApiBearerAuth('JWT-auth')
@Controller('api/flags')
@UseGuards(JwtAuthGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class FlagsController {
  constructor(private readonly flagsService: FlagsService) {}

  @Post()
  @ApiOperation({
    summary: 'Создать флаг',
    description:
      'Создать feature flag с типом (string, number, boolean) и значением по умолчанию. Можно указать рекомендованные метрики для экспериментов.',
  })
  @ApiResponse({ status: 201, description: 'Флаг создан' })
  @ApiResponse({
    status: 400,
    description: 'Некорректные данные или ключ уже существует',
  })
  create(@Body() dto: CreateFlagDto) {
    return this.flagsService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Список флагов',
    description: 'Получить все feature flags.',
  })
  @ApiResponse({ status: 200, description: 'Массив флагов' })
  findAll() {
    return this.flagsService.findAll();
  }

  @Get(':key')
  @ApiOperation({
    summary: 'Флаг по ключу',
    description: 'Получить флаг по ключу.',
  })
  @ApiParam({ name: 'key', example: 'button_color', description: 'Ключ флага' })
  @ApiResponse({ status: 200, description: 'Объект флага' })
  @ApiResponse({ status: 404, description: 'Флаг не найден' })
  findByKey(@Param('key') key: string) {
    return this.flagsService.findByKey(key);
  }

  @Patch(':key/default-value')
  @ApiOperation({
    summary: 'Изменить значение по умолчанию',
    description: 'Обновить defaultValue флага (когда эксперименты не активны).',
  })
  @ApiParam({ name: 'key', example: 'button_color', description: 'Ключ флага' })
  @ApiResponse({ status: 200, description: 'Флаг обновлён' })
  @ApiResponse({ status: 404, description: 'Флаг не найден' })
  updateDefaultValue(
    @Param('key') key: string,
    @Body() dto: UpdateFlagDefaultDto,
  ) {
    return this.flagsService.updateDefaultValue(key, dto.defaultValue);
  }

  @Patch(':key/recommended-metrics')
  @ApiOperation({
    summary: 'Изменить рекомендованные метрики',
    description:
      'Обновить список метрик, рекомендуемых для экспериментов с этим флагом.',
  })
  @ApiParam({ name: 'key', example: 'button_color', description: 'Ключ флага' })
  @ApiResponse({ status: 200, description: 'Флаг обновлён' })
  @ApiResponse({ status: 404, description: 'Флаг не найден' })
  updateRecommendedMetrics(
    @Param('key') key: string,
    @Body() dto: UpdateFlagRecommendedDto,
  ) {
    return this.flagsService.updateRecommendedMetrics(key, dto);
  }
}
