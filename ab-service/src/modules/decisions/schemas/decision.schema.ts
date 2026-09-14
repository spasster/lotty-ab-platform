import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type DecisionDocument = HydratedDocument<Decision>;

export const DECISION_SOURCE_VALUES = ['default', 'experiment'] as const;
export type DecisionSource = (typeof DECISION_SOURCE_VALUES)[number];

@Schema({ timestamps: true, collection: 'decisions' })
export class Decision {
  @Prop({ required: true, unique: true })
  decisionId: string;

  @Prop({ required: true })
  subjectId: string;

  @Prop({ required: true })
  flagKey: string;

  @Prop({ required: true, type: MongooseSchema.Types.Mixed })
  value: string | number | boolean;

  @Prop({ required: true, type: String, enum: DECISION_SOURCE_VALUES })
  source: DecisionSource;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Experiment',
    default: null,
  })
  experimentId?: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ExperimentVariant',
    default: null,
  })
  variantId?: Types.ObjectId;
}

export const DecisionSchema = SchemaFactory.createForClass(Decision);

DecisionSchema.index({ subjectId: 1, flagKey: 1 });
DecisionSchema.index({ decisionId: 1 });
DecisionSchema.index({ experimentId: 1, variantId: 1 });
