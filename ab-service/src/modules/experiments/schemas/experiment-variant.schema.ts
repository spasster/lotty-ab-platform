import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ExperimentVariantDocument = HydratedDocument<ExperimentVariant>;

@Schema({ timestamps: true, collection: 'experiment_variants' })
export class ExperimentVariant {
  @Prop({
    required: true,
    type: MongooseSchema.Types.ObjectId,
    ref: 'Experiment',
  })
  experimentId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, type: MongooseSchema.Types.Mixed })
  value: string | number | boolean;

  @Prop({ required: true, min: 0, max: 100 })
  weight: number;

  @Prop({ default: false })
  isControl: boolean;
}

export const ExperimentVariantSchema =
  SchemaFactory.createForClass(ExperimentVariant);

ExperimentVariantSchema.index({ experimentId: 1 });
