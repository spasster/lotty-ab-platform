import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export const COMPLETION_DECISION_VALUES = [
  'rollout_winner',
  'rollback',
  'no_effect',
] as const;
export type CompletionDecision = (typeof COMPLETION_DECISION_VALUES)[number];

export type ExperimentDocument = HydratedDocument<Experiment>;

export const EXPERIMENT_STATUS_VALUES = [
  'draft',
  'review',
  'approved',
  'running',
  'paused',
  'completed',
  'archived',
  'rejected',
] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUS_VALUES)[number];

@Schema({ timestamps: true, collection: 'experiments' })
export class Experiment {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true, ref: 'FeatureFlag' })
  flagKey: string;

  @Prop({ default: null })
  description?: string;

  @Prop({ default: 'draft', type: String, enum: EXPERIMENT_STATUS_VALUES })
  status: ExperimentStatus;

  @Prop({ default: 1 })
  currentVersion: number;

  @Prop({ required: true, min: 0, max: 100 })
  trafficAllocation: number;

  @Prop({ type: String, default: null })
  targetingExpression?: string;

  @Prop({ default: 0 })
  priority: number;

  @Prop({ type: String, default: null })
  ownerId?: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Team', default: null })
  teamId?: any;

  @Prop({ default: null })
  startedAt?: Date;

  @Prop({ default: null })
  completedAt?: Date;

  @Prop({
    default: null,
    type: String,
    enum: [...COMPLETION_DECISION_VALUES, null],
  })
  completionDecision?: CompletionDecision;

  @Prop({ default: null })
  completionComment?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ExperimentVariant',
    default: null,
  })
  winnerVariantId?: Types.ObjectId;

  @Prop({ default: false })
  rolledBack: boolean;

  @Prop({ type: String, default: null })
  hypothesis?: string;

  @Prop({ type: [String], default: [] })
  tags?: string[];

  @Prop({ type: String, default: null })
  targetingSummary?: string;

  @Prop({ type: String, default: null })
  platforms?: string;

  @Prop({ type: String, default: null })
  countries?: string;

  @Prop({ type: String, default: null })
  notes?: string;

  @Prop({ type: String, default: null })
  reportUrl?: string;

  @Prop({ type: String, default: null })
  ticketUrl?: string;
}

export const ExperimentSchema = SchemaFactory.createForClass(Experiment);

ExperimentSchema.index({ flagKey: 1, status: 1 });
ExperimentSchema.index(
  { flagKey: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['running', 'paused'] } },
  },
);
