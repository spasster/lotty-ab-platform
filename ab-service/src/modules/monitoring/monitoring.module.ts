import { Module, forwardRef } from '@nestjs/common';
import { DataQualityService } from './data-quality.service';
import { ExperimentsModule } from '../experiments/experiments.module';
import { EventsModule } from '../events/events.module';
import { DecisionsModule } from '../decisions/decisions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AppPrometheusModule } from '../prometheus/prometheus.module';
import { ClickHouseModule } from '../clickhouse/clickhouse.module';
import { GaugeCollectorService } from '../prometheus/gauge-collector.service';

@Module({
  imports: [
    ExperimentsModule,
    EventsModule,
    DecisionsModule,
    ClickHouseModule,
    forwardRef(() => NotificationsModule),
    AppPrometheusModule,
  ],
  providers: [DataQualityService, GaugeCollectorService],
  exports: [DataQualityService],
})
export class MonitoringModule {}
