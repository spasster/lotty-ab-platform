import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { join } from 'path';
import { LearningsService } from './learnings.service';
import { QueryLearningsDto } from './dto/query-learnings.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';

@ApiTags('Learnings')
@ApiBearerAuth('JWT-auth')
@Controller('api/learnings')
export class LearningsController {
  constructor(private readonly learningsService: LearningsService) {}

  @Get()
  @UseGuards(JwtAuthGuard, ViewerBlockGuard)
  @ApiOperation({
    summary: 'Список learnings',
    description:
      'Поиск и фильтрация learnings: полнотекстовый поиск (search), фильтры по флагу, владельцу, результату, датам, метрике, платформам, странам.',
  })
  @ApiResponse({ status: 200, description: 'Массив learnings' })
  async findAll(@Query() query: QueryLearningsDto) {
    return this.learningsService.findAll(query);
  }

  @Get('ui')
  @ApiOperation({
    summary: 'UI Learnings Library',
    description:
      'Отдаёт HTML-страницу с таблицей learnings, поиском и деталями.',
  })
  @ApiResponse({ status: 200, description: 'HTML страница' })
  serveUi(@Res() res: Response): void {
    const path = join(__dirname, 'learnings-ui.html');
    res.sendFile(path);
  }
}
