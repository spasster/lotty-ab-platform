import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Experiment, ExperimentSchema } from './schemas/experiment.schema';
import {
  ExperimentVariant,
  ExperimentVariantSchema,
} from './schemas/experiment-variant.schema';
import {
  ExperimentMetric,
  ExperimentMetricSchema,
} from './schemas/experiment-metric.schema';
import {
  ExperimentReview,
  ExperimentReviewSchema,
} from './schemas/experiment-review.schema';
import {
  ExperimentChangelog,
  ExperimentChangelogSchema,
} from './schemas/experiment-changelog.schema';
import {
  ExperimentSnapshot,
  ExperimentSnapshotSchema,
} from './schemas/experiment-snapshot.schema';
import { ExperimentsService } from './experiments.service';
import { ExperimentsController } from './experiments.controller';
import { FlagsModule } from '../flags/flags.module';
import { LearningsModule } from '../learnings/learnings.module';
import { MetricsModule } from '../metrics/metrics.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TeamsModule } from '../teams/teams.module';
import { UsersModule } from '../users/users.module';
import { TargetingDslModule } from '../targeting-dsl/targeting-dsl.module';
import { SystemModule } from '../system/system.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Experiment.name, schema: ExperimentSchema },
      { name: ExperimentVariant.name, schema: ExperimentVariantSchema },
      { name: ExperimentMetric.name, schema: ExperimentMetricSchema },
      { name: ExperimentReview.name, schema: ExperimentReviewSchema },
      { name: ExperimentChangelog.name, schema: ExperimentChangelogSchema },
      { name: ExperimentSnapshot.name, schema: ExperimentSnapshotSchema },
    ]),
    FlagsModule,
    MetricsModule,
    TeamsModule,
    UsersModule,
    TargetingDslModule,
    forwardRef(() => NotificationsModule),
    LearningsModule,
    SystemModule,
  ],
  controllers: [ExperimentsController],
  providers: [ExperimentsService],
  exports: [ExperimentsService, MongooseModule],
})
export class ExperimentsModule {}
