import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ExperimentReviewDocument = HydratedDocument<ExperimentReview>;

@Schema({ timestamps: true, collection: 'experiment_reviews' })
export class ExperimentReview {
  @Prop({ type: Types.ObjectId, ref: 'Experiment', required: true })
  experimentId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  reviewerId: Types.ObjectId;

  @Prop({ enum: ['approved', 'rejected', 'request_rework'], required: true })
  action: string;

  @Prop()
  comment?: string;
}

export const ExperimentReviewSchema =
  SchemaFactory.createForClass(ExperimentReview);

ExperimentReviewSchema.index({ experimentId: 1, createdAt: -1 });
ExperimentReviewSchema.index({ reviewerId: 1, createdAt: -1 });
ExperimentReviewSchema.index(
  { experimentId: 1, reviewerId: 1 },
  { unique: true },
);
