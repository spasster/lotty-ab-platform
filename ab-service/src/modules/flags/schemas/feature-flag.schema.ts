import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export type FeatureFlagDocument = HydratedDocument<FeatureFlag>;

export const FLAG_TYPE_VALUES = ['string', 'number', 'boolean'] as const;
export type FlagType = (typeof FLAG_TYPE_VALUES)[number];

export const FLAG_STATUS_VALUES = ['active', 'archived'] as const;
export type FlagStatus = (typeof FLAG_STATUS_VALUES)[number];

@Schema({ timestamps: true, collection: 'feature_flags' })
export class FeatureFlag {
  @Prop({ required: true, unique: true })
  key: string;

  @Prop({ required: true, type: String, enum: FLAG_TYPE_VALUES })
  type: FlagType;

  @Prop({ required: true, type: MongooseSchema.Types.Mixed })
  defaultValue: string | number | boolean;

  @Prop({ default: null })
  description?: string;

  @Prop({ default: 'active', type: String, enum: FLAG_STATUS_VALUES })
  status: FlagStatus;

  @Prop({
    type: [
      {
        metricKey: String,
        isPrimary: { type: Boolean, default: false },
        isGuardrail: { type: Boolean, default: false },
        threshold: Number,
      },
    ],
    default: undefined,
  })
  recommendedMetrics?: Array<{
    metricKey: string;
    isPrimary?: boolean;
    isGuardrail?: boolean;
    threshold?: number;
  }>;
}

export const FeatureFlagSchema = SchemaFactory.createForClass(FeatureFlag);

FeatureFlagSchema.index({ status: 1 });
