import { Controller, Post, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { DemoService, SeedResult } from './demo.service';

@ApiTags('Demo')
@Controller('api/demo')
export class DemoController {
  constructor(private readonly demoService: DemoService) {}

  @Post('seed')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Заполнить демо-данными',
    description:
      'Создаёт демо-пользователей, команду, флаги, эксперимент, решения и события. Если данные уже есть — 409.',
  })
  @ApiResponse({ status: 201, description: 'Демо-данные созданы' })
  @ApiResponse({ status: 409, description: 'Демо уже заполнено' })
  async seed(): Promise<SeedResult> {
    return this.demoService.seed();
  }

  @Post('clear')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Удалить демо-данные',
    description:
      'Удаляет всех демо-пользователей, команду, флаги demo_*, эксперименты Demo:*, решения и события с префиксом demo-.',
  })
  @ApiResponse({ status: 200, description: 'Демо-данные удалены' })
  async clear(): Promise<{ message: string }> {
    return this.demoService.clear();
  }
}
