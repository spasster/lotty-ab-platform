import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GuardrailsService } from './guardrails.service';
import {
  GuardrailEvent,
  GuardrailEventSchema,
} from './schemas/guardrail-event.schema';
import { ExperimentsModule } from '../experiments/experiments.module';
import { ReportsModule } from '../reports/reports.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AppPrometheusModule } from '../prometheus/prometheus.module';
import { MetricsModule } from '../metrics/metrics.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GuardrailEvent.name, schema: GuardrailEventSchema },
    ]),
    forwardRef(() => ExperimentsModule),
    ReportsModule,
    forwardRef(() => NotificationsModule),
    AppPrometheusModule,
    MetricsModule,
  ],
  providers: [GuardrailsService],
  exports: [GuardrailsService],
})
export class GuardrailsModule {}
