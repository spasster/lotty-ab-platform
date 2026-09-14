import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiProduces,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ReportsService } from './reports.service';
import { ExperimentsService } from '../experiments/experiments.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';

@ApiTags('Reports')
@ApiBearerAuth('JWT-auth')
@Controller('api/experiments')
@UseGuards(JwtAuthGuard, ViewerBlockGuard)
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly experimentsService: ExperimentsService,
  ) {}

  @Get(':id/report')
  @ApiOperation({
    summary: 'Отчёт по эксперименту',
    description:
      'Сгенерировать отчёт по эксперименту за указанный период. ' +
      'Включает метрики по вариантам, раздел dataQuality (полнота атрибуции, перекос трафика) ' +
      'и опциональную сегментацию по ключу из properties события. ' +
      'URL с параметрами from/to/segmentBy может использоваться как постоянная ссылка для обсуждения.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiQuery({
    name: 'from',
    required: true,
    example: '2024-01-01',
    description: 'Начало периода (ISO date)',
  })
  @ApiQuery({
    name: 'to',
    required: true,
    example: '2024-01-31',
    description: 'Конец периода (ISO date)',
  })
  @ApiQuery({
    name: 'segmentBy',
    required: false,
    example: 'country',
    description:
      'Ключ из properties события для разреза (country, app_version, platform, screen или произвольный).',
  })
  @ApiResponse({
    status: 200,
    description: 'Отчёт с метриками по вариантам и dataQuality',
  })
  @ApiResponse({ status: 400, description: 'Отсутствуют или неверные from/to' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async getReport(
    @Param('id') experimentId: string,
    @Query('from') fromStr?: string,
    @Query('to') toStr?: string,
    @Query('segmentBy') segmentBy?: string,
  ) {
    const { fromDate, toDate } = this.parseDateRange(fromStr, toStr);
    return this.reportsService.generateReport(
      experimentId,
      fromDate,
      toDate,
      segmentBy || undefined,
    );
  }

  @Get(':id/report/export')
  @ApiOperation({
    summary: 'Экспорт отчёта в CSV',
    description:
      'Возвращает отчёт по эксперименту в формате CSV. ' +
      'Поддерживает те же параметры, что и основной отчёт (from, to, segmentBy).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiQuery({ name: 'from', required: true, example: '2024-01-01' })
  @ApiQuery({ name: 'to', required: true, example: '2024-01-31' })
  @ApiQuery({ name: 'segmentBy', required: false, example: 'country' })
  @ApiProduces('text/csv')
  @ApiResponse({
    status: 200,
    description: 'CSV-файл с метриками по вариантам',
  })
  @ApiResponse({ status: 400, description: 'Отсутствуют или неверные from/to' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async exportReport(
    @Param('id') experimentId: string,
    @Query('from') fromStr?: string,
    @Query('to') toStr?: string,
    @Query('segmentBy') segmentBy?: string,
    @Res() res?: Response,
  ) {
    const { fromDate, toDate } = this.parseDateRange(fromStr, toStr);
    const experiment = await this.experimentsService.findById(experimentId);
    const report = await this.reportsService.generateReport(
      experimentId,
      fromDate,
      toDate,
      segmentBy || undefined,
    );
    const meta = {
      experimentName: experiment.name,
      hypothesis: experiment.hypothesis ?? '',
      period: { from: fromDate, to: toDate },
    };
    const csv = this.reportsService.reportToCsv(report, meta);

    res!
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="report-${experimentId}.csv"`,
      )
      .send(csv);
  }

  private parseDateRange(
    fromStr?: string,
    toStr?: string,
  ): { fromDate: Date; toDate: Date } {
    if (!fromStr || !toStr) {
      throw new BadRequestException(
        'Query parameters "from" and "to" (ISO dates) are required',
      );
    }
    const fromDate = new Date(fromStr);
    const toDate = new Date(toStr);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new BadRequestException('Invalid date format for "from" or "to"');
    }
    if (fromDate > toDate) {
      throw new BadRequestException('"from" must be before or equal to "to"');
    }
    return { fromDate, toDate };
  }
}
