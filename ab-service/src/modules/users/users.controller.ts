import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  UseGuards,
  UsePipes,
  ValidationPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiParam,
} from '@nestjs/swagger';
import { UsersService } from './users.service';
import { AuthService } from '../auth/auth.service';
import { UpdateNotificationSettingsDto } from './dto/update-notification-settings.dto';
import { CreateUserByAdminDto } from '../auth/dto/create-user-by-admin.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ViewerBlockGuard } from '../auth/guards/viewer-block.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserData } from '../auth/decorators/current-user.decorator';

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@Controller('api/users')
@UseGuards(JwtAuthGuard, RolesGuard, ViewerBlockGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  @Get('me')
  @ApiOperation({
    summary: 'Текущий пользователь',
    description: 'Возвращает профиль авторизованного пользователя.',
  })
  @ApiResponse({ status: 200, description: 'Профиль пользователя' })
  @ApiResponse({ status: 401, description: 'Не авторизован' })
  async getMe(@CurrentUser() user: CurrentUserData) {
    return this.usersService.findById(user.userId);
  }

  @Patch('me/notification-settings')
  @ApiOperation({
    summary: 'Свои настройки уведомлений',
    description:
      'Обновить настройки Telegram и email для текущего пользователя.',
  })
  @ApiResponse({ status: 200, description: 'Настройки обновлены' })
  @ApiResponse({ status: 401, description: 'Не авторизован' })
  async updateMyNotificationSettings(
    @CurrentUser() user: CurrentUserData,
    @Body() settings: UpdateNotificationSettingsDto,
  ) {
    return this.usersService.updateNotificationSettings(user.userId, settings);
  }

  @Patch(':id/notification-settings')
  @Roles('admin')
  @ApiOperation({
    summary: 'Настройки уведомлений другого пользователя',
    description:
      'Изменить настройки уведомлений любого пользователя. Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID пользователя',
  })
  @ApiResponse({ status: 200, description: 'Настройки обновлены' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Пользователь не найден' })
  async updateNotificationSettings(
    @Param('id') id: string,
    @Body() settings: UpdateNotificationSettingsDto,
  ) {
    return this.usersService.updateNotificationSettings(id, settings);
  }

  @Get('me/telegram-token')
  @ApiOperation({
    summary: 'Токен для привязки Telegram',
    description:
      'Сгенерировать одноразовый токен для команды /start в боте Telegram.',
  })
  @ApiResponse({ status: 200, description: 'Токен в поле token' })
  @ApiResponse({ status: 401, description: 'Не авторизован' })
  async generateTelegramToken(@CurrentUser() user: CurrentUserData) {
    const token = await this.usersService.generateTelegramToken(user.userId);
    return { token };
  }

  // Admin endpoints
  @Post()
  @Roles('admin')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Создать пользователя',
    description:
      'Создать нового пользователя с заданной ролью (experimenter, approver, viewer, admin). Только admin.',
  })
  @ApiResponse({ status: 201, description: 'Пользователь создан' })
  @ApiResponse({
    status: 400,
    description: 'Некорректные данные или email уже занят',
  })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  async createUser(@Body() dto: CreateUserByAdminDto) {
    return this.authService.createUserByAdmin(dto);
  }

  @Get()
  @Roles('admin')
  @ApiOperation({
    summary: 'Список пользователей',
    description: 'Получить всех пользователей. Только admin.',
  })
  @ApiResponse({ status: 200, description: 'Массив пользователей' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  async getAllUsers() {
    return this.usersService.findAll();
  }

  @Patch(':id/role')
  @Roles('admin')
  @ApiOperation({
    summary: 'Изменить роль пользователя',
    description:
      'Установить роль: admin, experimenter, approver, viewer. Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID пользователя',
  })
  @ApiResponse({ status: 200, description: 'Пользователь обновлён' })
  @ApiResponse({ status: 400, description: 'Некорректная роль' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Пользователь не найден' })
  async updateUserRole(@Param('id') id: string, @Body('role') role: string) {
    return this.usersService.updateRole(id, role);
  }

  @Patch(':id/status')
  @Roles('admin')
  @ApiOperation({
    summary: 'Изменить статус пользователя',
    description: 'Активировать или деактивировать пользователя. Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID пользователя',
  })
  @ApiResponse({ status: 200, description: 'Статус обновлён' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({ status: 404, description: 'Пользователь не найден' })
  async updateUserStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.usersService.updateStatus(id, status);
  }

  @Patch(':id/team')
  @Roles('admin')
  @ApiOperation({
    summary: 'Назначить пользователя в команду',
    description:
      'Установить teamId пользователя (или сбросить при пустом teamId). Только admin.',
  })
  @ApiParam({
    name: 'id',
    example: '507f1f77bcf86cd799439011',
    description: 'ID пользователя',
  })
  @ApiResponse({ status: 200, description: 'Команда назначена' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  @ApiResponse({
    status: 404,
    description: 'Пользователь или команда не найдены',
  })
  async assignUserToTeam(
    @Param('id') id: string,
    @Body('teamId') teamId: string,
  ) {
    return this.usersService.assignToTeam(id, teamId);
  }
}
