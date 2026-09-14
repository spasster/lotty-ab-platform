import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { TeamsModule } from './modules/teams/teams.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { FlagsModule } from './modules/flags/flags.module';
import { ExperimentsModule } from './modules/experiments/experiments.module';
import { DecisionsModule } from './modules/decisions/decisions.module';
import { EventsModule } from './modules/events/events.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { ReportsModule } from './modules/reports/reports.module';
import { GuardrailsModule } from './modules/guardrails/guardrails.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { HealthModule } from './modules/health/health.module';
import { BootstrapModule } from './modules/bootstrap/bootstrap.module';
import { SystemModule } from './modules/system/system.module';
import { AppPrometheusModule } from './modules/prometheus/prometheus.module';
import { ClickHouseModule } from './modules/clickhouse/clickhouse.module';
import { DemoModule } from './modules/demo/demo.module';
import { TargetingDslModule } from './modules/targeting-dsl/targeting-dsl.module';
import { LearningsModule } from './modules/learnings/learnings.module';
import configuration from './config/configuration';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        autoLogging: true,
        transport: isProduction
          ? undefined
          : {
              target: 'pino-pretty',
              options: {
                colorize: true,
                singleLine: true,
                translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
                ignore: 'pid,hostname',
              },
            },
        level: isProduction ? 'info' : 'debug',
      },
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('mongodb.uri'),
      }),
      inject: [ConfigService],
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        redis: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
        },
      }),
      inject: [ConfigService],
    }),
    ScheduleModule.forRoot(),
    AppPrometheusModule,
    ClickHouseModule,
    AuthModule,
    UsersModule,
    TeamsModule,
    NotificationsModule,
    FlagsModule,
    ExperimentsModule,
    DecisionsModule,
    EventsModule,
    MetricsModule,
    ReportsModule,
    GuardrailsModule,
    MonitoringModule,
    HealthModule,
    BootstrapModule,
    SystemModule,
    DemoModule,
    TargetingDslModule,
    LearningsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
