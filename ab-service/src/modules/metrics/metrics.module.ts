import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Metric, MetricSchema } from './schemas/metric.schema';
import {
  MetricPreset,
  MetricPresetSchema,
} from './schemas/metric-preset.schema';
import { MetricsService } from './metrics.service';
import { MetricPresetsService } from './metric-presets.service';
import { MetricsController } from './metrics.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Metric.name, schema: MetricSchema },
      { name: MetricPreset.name, schema: MetricPresetSchema },
    ]),
  ],
  controllers: [MetricsController],
  providers: [MetricsService, MetricPresetsService],
  exports: [MetricsService, MetricPresetsService],
})
export class MetricsModule {}
