import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ExperimentLearningDocument = HydratedDocument<ExperimentLearning>;

export const LEARNING_RESULT_VALUES = [
  'rollout_winner',
  'rollback',
  'no_effect',
] as const;
export type LearningResult = (typeof LEARNING_RESULT_VALUES)[number];

@Schema({ timestamps: true, collection: 'experiment_learnings' })
export class ExperimentLearning {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Experiment',
    required: true,
    unique: true,
  })
  experimentId: Types.ObjectId;

  @Prop()
  experimentName?: string;

  @Prop()
  hypothesis?: string;

  @Prop()
  primaryMetricKey?: string;

  @Prop({
    type: [
      {
        metricKey: String,
        threshold: Number,
        action: String,
      },
    ],
    default: [],
  })
  guardrailsSummary?: Array<{
    metricKey: string;
    threshold?: number;
    action?: string;
  }>;

  @Prop({ required: true, type: String, enum: LEARNING_RESULT_VALUES })
  result: LearningResult;

  @Prop({
    type: {
      flagKey: String,
      tags: [String],
      targetingSummary: String,
      platforms: String,
      countries: String,
    },
    default: () => ({}),
  })
  context?: {
    flagKey?: string;
    tags?: string[];
    targetingSummary?: string;
    platforms?: string;
    countries?: string;
  };

  @Prop({
    type: {
      reportUrl: String,
      ticketUrl: String,
    },
    default: () => ({}),
  })
  links?: {
    reportUrl?: string;
    ticketUrl?: string;
  };

  @Prop()
  notes?: string;

  @Prop()
  ownerId?: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const ExperimentLearningSchema =
  SchemaFactory.createForClass(ExperimentLearning);

ExperimentLearningSchema.index(
  {
    hypothesis: 'text',
    notes: 'text',
    experimentName: 'text',
    'context.tags': 'text',
  },
  {
    weights: { hypothesis: 2, notes: 1, experimentName: 2, 'context.tags': 1 },
  },
);
ExperimentLearningSchema.index({ 'context.flagKey': 1 });
ExperimentLearningSchema.index({ result: 1 });
ExperimentLearningSchema.index({ ownerId: 1 });
ExperimentLearningSchema.index({ updatedAt: 1 });
ExperimentLearningSchema.index({ primaryMetricKey: 1 });
ExperimentLearningSchema.index({ experimentId: 1 }, { unique: true });
