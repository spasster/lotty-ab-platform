import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export type MetricDocument = HydratedDocument<Metric>;

export const METRIC_AGGREGATION_VALUES = [
  'rate',
  'count',
  'sum',
  'avg',
  'percentile',
  'custom',
] as const;
export type MetricAggregation = (typeof METRIC_AGGREGATION_VALUES)[number];

export const METRIC_CATEGORY_VALUES = [
  'engagement',
  'conversion',
  'quality',
  'performance',
  'revenue',
  'retention',
] as const;
export type MetricCategory = (typeof METRIC_CATEGORY_VALUES)[number];

export const METRIC_UNIT_VALUES = [
  'percent',
  'seconds',
  'milliseconds',
  'count',
  'currency',
] as const;
export type MetricUnit = (typeof METRIC_UNIT_VALUES)[number];

export const METRIC_STATUS_VALUES = ['active', 'archived'] as const;
export type MetricStatus = (typeof METRIC_STATUS_VALUES)[number];

@Schema({ timestamps: true, collection: 'metrics' })
export class Metric {
  @Prop({ required: true, unique: true })
  key: string;

  @Prop({ required: true })
  name: string;

  @Prop({ default: null })
  description?: string;

  @Prop({ type: String, enum: METRIC_CATEGORY_VALUES, default: null })
  category?: MetricCategory;

  @Prop({ type: [String], default: [] })
  tags?: string[];

  @Prop({ default: null })
  numeratorEvent?: string;

  @Prop({ default: null })
  denominatorEvent?: string;

  @Prop({ required: true, type: String, enum: METRIC_AGGREGATION_VALUES })
  aggregation: MetricAggregation;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  calculationConfig?: Record<string, unknown>;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  eventFilter?: Record<string, unknown>;

  @Prop({ type: String, enum: METRIC_UNIT_VALUES, default: null })
  unit?: MetricUnit;

  @Prop({ default: false })
  isCoreMetric: boolean;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  typicalRange?: { min: number; max: number };

  @Prop({ default: true })
  higherIsBetter: boolean;

  @Prop({ default: false })
  canBeGuardrail: boolean;

  @Prop({ default: null })
  defaultThreshold?: number;

  @Prop({ default: 'active', type: String, enum: METRIC_STATUS_VALUES })
  status: MetricStatus;
}

export const MetricSchema = SchemaFactory.createForClass(Metric);

MetricSchema.index({ key: 1 }, { unique: true });
MetricSchema.index({ status: 1 });
MetricSchema.index({ category: 1 });
MetricSchema.index({ isCoreMetric: 1 });
MetricSchema.index({ canBeGuardrail: 1 });
