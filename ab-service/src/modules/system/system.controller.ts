import {
  Controller,
  Get,
  Patch,
  Body,
  UsePipes,
  ValidationPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { SystemService } from './system.service';
import { UpdateUserProtectionDto } from './dto/update-system-settings.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('System')
@ApiBearerAuth('JWT-auth')
@Controller('api/system')
@UseGuards(JwtAuthGuard, RolesGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class SystemController {
  constructor(private readonly systemService: SystemService) {}

  @Get('settings/user-protection')
  @ApiOperation({
    summary: 'Настройки защиты пользователей',
    description:
      'Получить текущую конфигурацию механизма защиты от постоянного участия в экспериментах (quota, cooldown).',
  })
  @ApiResponse({
    status: 200,
    description: 'Конфигурация защиты пользователей',
  })
  async getProtectionConfig() {
    return this.systemService.getProtectionConfig();
  }

  @Patch('settings/user-protection')
  @Roles('admin')
  @ApiOperation({
    summary: 'Обновить настройки защиты пользователей',
    description:
      'Изменить параметры quota, cooldown trigger/window/duration, или включить/выключить механизм. Только admin.',
  })
  @ApiResponse({ status: 200, description: 'Настройки обновлены' })
  @ApiResponse({ status: 403, description: 'Только для admin' })
  async updateProtectionConfig(@Body() dto: UpdateUserProtectionDto) {
    return this.systemService.updateProtectionConfig(dto);
  }
}
