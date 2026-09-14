import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Decision, DecisionSchema } from '../decisions/schemas/decision.schema';
import {
  ExperimentVariant,
  ExperimentVariantSchema,
} from '../experiments/schemas/experiment-variant.schema';
import {
  ExperimentMetric,
  ExperimentMetricSchema,
} from '../experiments/schemas/experiment-metric.schema';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';
import { MetricsModule } from '../metrics/metrics.module';
import { EventsModule } from '../events/events.module';
import { ExperimentsModule } from '../experiments/experiments.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Decision.name, schema: DecisionSchema },
      { name: ExperimentVariant.name, schema: ExperimentVariantSchema },
      { name: ExperimentMetric.name, schema: ExperimentMetricSchema },
    ]),
    MetricsModule,
    EventsModule,
    forwardRef(() => ExperimentsModule),
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
