import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ExperimentMetricDocument = HydratedDocument<ExperimentMetric>;

@Schema({ timestamps: true, collection: 'experiment_metrics' })
export class ExperimentMetric {
  @Prop({
    required: true,
    type: MongooseSchema.Types.ObjectId,
    ref: 'Experiment',
  })
  experimentId: Types.ObjectId;

  @Prop({ required: true })
  metricKey: string;

  @Prop({ default: false })
  isPrimary: boolean;

  @Prop({ default: false })
  isGuardrail: boolean;

  @Prop({ default: null })
  threshold?: number;

  @Prop({ default: null })
  action?: string;

  @Prop({ default: null })
  windowMinutes?: number;
}

export const ExperimentMetricSchema =
  SchemaFactory.createForClass(ExperimentMetric);

ExperimentMetricSchema.index({ experimentId: 1 });
