import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { ClickHouseModule } from '../clickhouse/clickhouse.module';
import { DemoService } from './demo.service';
import { DemoController } from './demo.controller';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Team, TeamSchema } from '../teams/schemas/team.schema';
import {
  FeatureFlag,
  FeatureFlagSchema,
} from '../flags/schemas/feature-flag.schema';
import {
  Experiment,
  ExperimentSchema,
} from '../experiments/schemas/experiment.schema';
import {
  ExperimentVariant,
  ExperimentVariantSchema,
} from '../experiments/schemas/experiment-variant.schema';
import {
  ExperimentMetric,
  ExperimentMetricSchema,
} from '../experiments/schemas/experiment-metric.schema';
import { Decision, DecisionSchema } from '../decisions/schemas/decision.schema';

@Module({
  imports: [
    AuthModule,
    ClickHouseModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Team.name, schema: TeamSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
      { name: Experiment.name, schema: ExperimentSchema },
      { name: ExperimentVariant.name, schema: ExperimentVariantSchema },
      { name: ExperimentMetric.name, schema: ExperimentMetricSchema },
      { name: Decision.name, schema: DecisionSchema },
    ]),
  ],
  controllers: [DemoController],
  providers: [DemoService],
  exports: [DemoService],
})
export class DemoModule {}
