import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import Redis from 'ioredis';
import { Decision, DecisionSchema } from './schemas/decision.schema';
import {
  SubjectCooldown,
  SubjectCooldownSchema,
} from './schemas/subject-cooldown.schema';
import { DecisionsService } from './decisions.service';
import { DecisionsController } from './decisions.controller';
import { SubjectProtectionService } from './subject-protection.service';
import { DecideCacheService, DECIDE_CACHE_REDIS } from './decide-cache.service';
import { FlagsModule } from '../flags/flags.module';
import { ExperimentsModule } from '../experiments/experiments.module';
import { SystemModule } from '../system/system.module';
import { AppPrometheusModule } from '../prometheus/prometheus.module';
import { TargetingDslModule } from '../targeting-dsl/targeting-dsl.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Decision.name, schema: DecisionSchema },
      { name: SubjectCooldown.name, schema: SubjectCooldownSchema },
    ]),
    FlagsModule,
    ExperimentsModule,
    SystemModule,
    AppPrometheusModule,
    TargetingDslModule,
  ],
  controllers: [DecisionsController],
  providers: [
    {
      provide: DECIDE_CACHE_REDIS,
      useFactory: (config: ConfigService) =>
        new Redis({
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6379),
        }),
      inject: [ConfigService],
    },
    DecideCacheService,
    DecisionsService,
    SubjectProtectionService,
  ],
  exports: [DecisionsService, MongooseModule],
})
export class DecisionsModule {}
