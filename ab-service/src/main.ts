import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { EventsService } from './modules/events/events.service';
import { MetricsService } from './modules/metrics/metrics.service';
import { MetricPresetsService } from './modules/metrics/metric-presets.service';
import { SystemService } from './modules/system/system.service';
import { HttpMetricsInterceptor } from './modules/prometheus/http-metrics.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const logger = app.get(Logger);
  app.useLogger(logger);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  app.enableCors();
  app.useGlobalInterceptors(app.get(HttpMetricsInterceptor));

  // Swagger configuration
  const config = new DocumentBuilder()
    .setTitle('A/B Testing Platform API')
    .setDescription(
      'API для A/B тестирования с управлением экспериментами, командами, guardrails и уведомлениями в Telegram',
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Введите JWT токен',
        in: 'header',
      },
      'JWT-auth',
    )
    .addTag('Auth', 'Аутентификация и авторизация')
    .addTag('Users', 'Управление пользователями')
    .addTag('Teams', 'Управление командами и аппрувер-группами')
    .addTag('Experiments', 'Управление экспериментами')
    .addTag('Flags', 'Feature flags')
    .addTag('Metrics', 'Метрики и пресеты')
    .addTag('Decisions', 'Decision API')
    .addTag('Events', 'Трекинг событий')
    .addTag('Reports', 'Отчёты по экспериментам')
    .addTag('System', 'Системные настройки')
    .addTag('Health', 'Health checks')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const eventsService = app.get(EventsService);
  await eventsService.seedEventTypes();
  logger.log('Event types seeded', 'Bootstrap');

  const metricsService = app.get(MetricsService);
  await metricsService.seedMetrics();
  logger.log('Metrics seeded', 'Bootstrap');

  const metricPresetsService = app.get(MetricPresetsService);
  await metricPresetsService.seedPresets();
  logger.log('Metric presets seeded', 'Bootstrap');

  const systemService = app.get(SystemService);
  await systemService.seedDefaultSettings();
  logger.log('System settings seeded', 'Bootstrap');

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  logger.log(
    `Application is running on: http://localhost:${port}`,
    'Bootstrap',
  );
  logger.log(`Swagger UI: http://localhost:${port}/api/docs`, 'Bootstrap');
}

void bootstrap();
