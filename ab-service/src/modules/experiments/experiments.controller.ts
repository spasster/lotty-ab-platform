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
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { ExperimentsService } from './experiments.service';
import { LearningsService } from '../learnings/learnings.service';
import { UpdateLearningDto } from '../learnings/dto/update-learning.dto';
import { CreateExperimentDto } from './dto/create-experiment.dto';
import { UpdateExperimentDto } from './dto/update-experiment.dto';
import { CompleteExperimentDto } from './dto/complete-experiment.dto';
import { UpdateTrafficDto } from './dto/update-traffic.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserData } from '../auth/decorators/current-user.decorator';

@ApiTags('Experiments')
@ApiBearerAuth('JWT-auth')
@Controller('api/experiments')
@UseGuards(JwtAuthGuard, RolesGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class ExperimentsController {
  constructor(
    private readonly experimentsService: ExperimentsService,
    private readonly learningsService: LearningsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Создать эксперимент',
    description:
      'Создать эксперимент для флага. Автор берётся из текущего пользователя (experimenter). Требуется одобрение команды перед запуском.',
  })
  @ApiResponse({ status: 201, description: 'Эксперимент создан' })
  @ApiResponse({
    status: 400,
    description: 'Некорректные данные или флаг не найден',
  })
  @ApiResponse({ status: 403, description: 'Роль viewer не может создавать' })
  async create(
    @Body() dto: CreateExperimentDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return this.experimentsService.create(dto, user.userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Детали эксперимента',
    description: 'Получить эксперимент и его варианты.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент с массивом variants' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async findOne(@Param('id') id: string) {
    const experiment = await this.experimentsService.findById(id);
    const variants = await this.experimentsService.getVariants(id);
    return {
      ...experiment.toObject(),
      variants,
    };
  }

  @Post(':id/start')
  @Roles('approver', 'admin')
  @ApiOperation({
    summary: 'Запустить эксперимент',
    description:
      'Запустить эксперимент после одобрения. Может только admin или апрувер команды этого эксперимента.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент запущен' })
  @ApiResponse({
    status: 400,
    description: 'Недостаточно одобрений или уже запущен',
  })
  @ApiResponse({
    status: 403,
    description: 'Нет прав на запуск (не апрувер команды)',
  })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async start(@Param('id') id: string, @CurrentUser() user: CurrentUserData) {
    return this.experimentsService.start(id, user.userId);
  }

  @Post(':id/pause')
  @ApiOperation({
    summary: 'Приостановить эксперимент',
    description: 'Остановить выдачу вариантов; данные сохраняются.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент приостановлен' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async pause(@Param('id') id: string) {
    return this.experimentsService.pause(id);
  }

  @Patch(':id/traffic')
  @ApiOperation({
    summary: 'Изменить долю трафика',
    description: 'Обновить trafficAllocation (0–100%).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Трафик обновлён' })
  @ApiResponse({ status: 400, description: 'Некорректное значение' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async updateTraffic(@Param('id') id: string, @Body() dto: UpdateTrafficDto) {
    return this.experimentsService.increaseTraffic(id, dto);
  }

  @Get(':id/variants')
  @ApiOperation({
    summary: 'Варианты эксперимента',
    description: 'Список вариантов с весами и значениями флага.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Массив вариантов' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async getVariants(@Param('id') id: string) {
    return this.experimentsService.getVariants(id);
  }

  @Post(':id/request-review')
  @ApiOperation({
    summary: 'Запросить ревью',
    description:
      'Отправить эксперимент на одобрение апруверам команды (уведомления).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Ревью запрошено' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async requestReview(@Param('id') id: string) {
    return this.experimentsService.requestReview(id);
  }

  @Post(':id/approve')
  @Roles('approver', 'admin')
  @ApiOperation({
    summary: 'Одобрить эксперимент',
    description:
      'Добавить своё одобрение. Достаточно minApprovals от апруверов команды (или один admin) для запуска.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Одобрение учтено' })
  @ApiResponse({
    status: 400,
    description: 'Уже одобрен или не в списке апруверов',
  })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserData,
    @Body('comment') comment?: string,
  ) {
    return this.experimentsService.approve(id, user.userId, comment);
  }

  @Post(':id/reject')
  @Roles('approver', 'admin')
  @ApiOperation({
    summary: 'Отклонить эксперимент',
    description:
      'Отклонить эксперимент с комментарием. Статус переходит в rejected.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент отклонён' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async reject(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserData,
    @Body('comment') comment: string,
  ) {
    return this.experimentsService.reject(id, user.userId, comment);
  }

  @Post(':id/complete')
  @ApiOperation({
    summary: 'Завершить эксперимент',
    description:
      'Завершить эксперимент с решением: rollout_winner, rollback или no_effect. Обязательны комментарий и (для rollout_winner) ID варианта-победителя.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент завершён с решением' })
  @ApiResponse({ status: 400, description: 'Некорректные данные или статус' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async complete(
    @Param('id') id: string,
    @Body() dto: CompleteExperimentDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return this.experimentsService.complete(id, dto, user.userId);
  }

  @Get(':id/changelog')
  @ApiOperation({
    summary: 'История изменений',
    description:
      'Лог действий по эксперименту (создание, одобрение, старт, пауза и т.д.).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Массив записей changelog' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async getChangelog(@Param('id') id: string) {
    return this.experimentsService.getChangelog(id);
  }

  @Get(':id/reviews')
  @ApiOperation({
    summary: 'Ревью эксперимента',
    description: 'Список одобрений и отклонений с комментариями.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Массив ревью' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async getReviews(@Param('id') id: string) {
    return this.experimentsService.getReviews(id);
  }

  @Get(':id/learning')
  @ApiOperation({
    summary: 'Learning по эксперименту',
    description:
      'Структурированная запись learning для завершённого эксперимента.',
  })
  @ApiParam({ name: 'id', description: 'ID эксперимента' })
  @ApiResponse({ status: 200, description: 'Learning' })
  @ApiResponse({ status: 404, description: 'Learning не найден' })
  async getLearning(@Param('id') id: string) {
    return this.learningsService.findOneByExperimentId(id);
  }

  @Patch(':id/learning')
  @ApiOperation({
    summary: 'Обновить learning',
    description:
      'Обновить гипотезу, теги, заметки, ссылки и др. Аудит: updatedBy, changelog.',
  })
  @ApiParam({ name: 'id', description: 'ID эксперимента' })
  @ApiResponse({ status: 200, description: 'Learning обновлён' })
  @ApiResponse({ status: 404, description: 'Learning не найден' })
  async updateLearning(
    @Param('id') id: string,
    @Body() dto: UpdateLearningDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return this.learningsService.update(id, dto, user.userId);
  }

  @Get(':id/similar')
  @ApiOperation({
    summary: 'Похожие эксперименты',
    description:
      'Список похожих экспериментов по флагу, тегам, метрике, результату. Для каждого указано, были ли guardrail triggers.',
  })
  @ApiParam({ name: 'id', description: 'ID эксперимента' })
  @ApiQuery({
    name: 'limit',
    required: false,
    example: 5,
    description: 'Макс. число результатов',
  })
  @ApiResponse({
    status: 200,
    description: 'Массив похожих с итогом и рисками',
  })
  async getSimilar(@Param('id') id: string, @Query('limit') limit?: string) {
    const limitNum = limit ? Math.min(parseInt(limit, 10) || 5, 20) : 5;
    return this.learningsService.findSimilar(id, limitNum);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Обновить эксперимент',
    description:
      'Редактировать конфигурацию эксперимента. Разрешено только в статусе draft (заморозка после старта).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({
    status: 200,
    description: 'Эксперимент обновлён, версия инкрементирована',
  })
  @ApiResponse({
    status: 400,
    description: 'Эксперимент не в draft или некорректные данные',
  })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateExperimentDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return this.experimentsService.update(id, dto, user.userId);
  }

  @Post(':id/resume')
  @ApiOperation({
    summary: 'Возобновить эксперимент',
    description: 'Возобновить эксперимент из паузы (paused -> running).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент возобновлён' })
  @ApiResponse({ status: 400, description: 'Эксперимент не на паузе' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async resume(@Param('id') id: string) {
    return this.experimentsService.resume(id);
  }

  @Post(':id/archive')
  @ApiOperation({
    summary: 'Архивировать эксперимент',
    description:
      'Перевести завершённый эксперимент в архив (completed -> archived).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент архивирован' })
  @ApiResponse({ status: 400, description: 'Эксперимент не завершён' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async archive(@Param('id') id: string) {
    return this.experimentsService.archive(id);
  }

  @Post(':id/revise')
  @ApiOperation({
    summary: 'Доработать отклонённый эксперимент',
    description:
      'Вернуть отклонённый эксперимент в черновик для доработки (rejected -> draft). Очищает старые ревью, инкрементирует версию.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Эксперимент возвращён в draft' })
  @ApiResponse({ status: 400, description: 'Эксперимент не отклонён' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async revise(@Param('id') id: string) {
    return this.experimentsService.revise(id);
  }

  @Post(':id/request-rework')
  @Roles('approver', 'admin')
  @ApiOperation({
    summary: 'Запросить доработку',
    description:
      'Апрувер возвращает эксперимент из ревью в черновик с комментарием (review -> draft).',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({
    status: 200,
    description: 'Эксперимент возвращён на доработку',
  })
  @ApiResponse({ status: 400, description: 'Эксперимент не на ревью' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async requestRework(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserData,
    @Body('comment') comment: string,
  ) {
    return this.experimentsService.requestRework(id, user.userId, comment);
  }

  @Get(':id/versions')
  @ApiOperation({
    summary: 'Версии эксперимента',
    description: 'Список всех снимков конфигурации (версий) эксперимента.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiResponse({ status: 200, description: 'Массив версий' })
  @ApiResponse({ status: 404, description: 'Эксперимент не найден' })
  async getVersions(@Param('id') id: string) {
    return this.experimentsService.getVersions(id);
  }

  @Get(':id/versions/:version')
  @ApiOperation({
    summary: 'Конкретная версия эксперимента',
    description: 'Получить снимок конфигурации конкретной версии.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID эксперимента',
  })
  @ApiParam({ name: 'version', example: '1', description: 'Номер версии' })
  @ApiResponse({ status: 200, description: 'Снимок конфигурации' })
  @ApiResponse({ status: 404, description: 'Версия не найдена' })
  async getVersion(@Param('id') id: string, @Param('version') version: string) {
    return this.experimentsService.getVersion(id, parseInt(version, 10));
  }
}
