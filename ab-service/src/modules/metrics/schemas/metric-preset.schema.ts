import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MetricPresetDocument = HydratedDocument<MetricPreset>;

export interface PresetMetric {
  metricKey: string;
  isPrimary?: boolean;
  isGuardrail?: boolean;
  threshold?: number;
  action?: string;
  windowMinutes?: number;
}

@Schema({ timestamps: true, collection: 'metric_presets' })
export class MetricPreset {
  @Prop({ required: true, unique: true })
  key: string;

  @Prop({ required: true })
  name: string;

  @Prop({ default: null })
  description?: string;

  @Prop({ default: null })
  category?: string;

  @Prop({ type: [Object], required: true })
  metrics: PresetMetric[];

  @Prop({ default: 'active' })
  status: string;
}

export const MetricPresetSchema = SchemaFactory.createForClass(MetricPreset);

MetricPresetSchema.index({ key: 1 }, { unique: true });
MetricPresetSchema.index({ status: 1 });
