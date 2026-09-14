import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiParam,
} from '@nestjs/swagger';
import { TeamsService } from './teams.service';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserData } from '../auth/decorators/current-user.decorator';

@ApiTags('Teams')
@ApiBearerAuth('JWT-auth')
@Controller('api/teams')
@UseGuards(JwtAuthGuard, RolesGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  @Roles('admin')
  @ApiOperation({
    summary: 'Создать команду',
    description:
      'Создать новую команду с участниками и апруверами. Только admin. ownerId устанавливается в текущего пользователя.',
  })
  @ApiResponse({ status: 201, description: 'Команда создана' })
  @ApiResponse({ status: 400, description: 'Некорректные данные' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  async create(
    @Body() dto: CreateTeamDto,
    @CurrentUser() user: CurrentUserData,
  ) {
    return this.teamsService.create(dto, user.userId);
  }

  @Get()
  @ApiOperation({
    summary: 'Список команд',
    description: 'Получить все команды.',
  })
  @ApiResponse({ status: 200, description: 'Массив команд' })
  async findAll() {
    return this.teamsService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Детали команды',
    description: 'Получить команду по ID.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID команды',
  })
  @ApiResponse({ status: 200, description: 'Объект команды' })
  @ApiResponse({ status: 404, description: 'Команда не найдена' })
  async findOne(@Param('id') id: string) {
    return this.teamsService.findById(id);
  }

  @Patch(':id')
  @Roles('admin')
  @ApiOperation({
    summary: 'Обновить команду',
    description:
      'Изменить название, описание, minApprovals или статус. Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID команды',
  })
  @ApiResponse({ status: 200, description: 'Команда обновлена' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Команда не найдена' })
  async update(@Param('id') id: string, @Body() dto: UpdateTeamDto) {
    return this.teamsService.update(id, dto);
  }

  @Post(':id/members')
  @Roles('admin')
  @ApiOperation({
    summary: 'Добавить в команду',
    description:
      'Добавить пользователя по userId. По роли: experimenter попадает в memberIds и получает user.teamId, approver — в approverIds. Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID команды',
  })
  @ApiResponse({ status: 200, description: 'Команда с обновлённым составом' })
  @ApiResponse({
    status: 400,
    description: 'Пользователь уже в команде или роль не experimenter/approver',
  })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({
    status: 404,
    description: 'Команда или пользователь не найдены',
  })
  async addToTeam(@Param('id') id: string, @Body() dto: AddMemberDto) {
    return this.teamsService.addToTeam(id, dto.userId);
  }

  @Delete(':id/members/:userId')
  @Roles('admin')
  @ApiOperation({
    summary: 'Удалить из команды',
    description:
      'Убрать пользователя из memberIds и approverIds; при необходимости обнулить user.teamId. Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID команды',
  })
  @ApiParam({
    name: 'userId',
    example: '507f1f77bcf86cd799439012',
    description: 'ID пользователя',
  })
  @ApiResponse({ status: 200, description: 'Команда обновлена' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Команда не найдена' })
  async removeFromTeam(
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.teamsService.removeFromTeam(id, userId);
  }
}
