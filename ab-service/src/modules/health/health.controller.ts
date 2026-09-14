import { Controller, Get, Res, HttpStatus } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { Response } from 'express';
import { Connection } from 'mongoose';
import { ClickHouseService } from '../clickhouse/clickhouse.service';

const CONNECTED_STATE = 1;

@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly clickhouse: ClickHouseService,
  ) {}

  @Get('health')
  @ApiOperation({
    summary: 'Liveness',
    description: 'Проверка живости сервиса (без проверки БД).',
  })
  @ApiResponse({ status: 200, description: 'status: ok, timestamp' })
  health() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Readiness',
    description:
      'Проверка готовности: подключение к БД и uptime. 503 при недоступности БД.',
  })
  @ApiResponse({
    status: 200,
    description: 'status: ready, checks: { database, clickhouse, uptime }',
  })
  @ApiResponse({
    status: 503,
    description: 'Сервис не готов (например БД недоступна)',
  })
  async ready(@Res({ passthrough: true }) res: Response) {
    const checks: { database: boolean; clickhouse: boolean; uptime: number } = {
      database: false,
      clickhouse: false,
      uptime: process.uptime(),
    };

    try {
      if ((this.connection.readyState as number) === CONNECTED_STATE) {
        checks.database = true;
      }
    } catch {
      // ignore
    }

    checks.clickhouse = await this.clickhouse.ping();

    const allReady = checks.database && checks.clickhouse;
    const status = allReady ? 'ready' : 'not_ready';
    const httpStatus = allReady
      ? HttpStatus.OK
      : HttpStatus.SERVICE_UNAVAILABLE;
    res.status(httpStatus);

    return {
      status,
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
