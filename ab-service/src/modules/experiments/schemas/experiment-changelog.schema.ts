import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ExperimentChangelogDocument = HydratedDocument<ExperimentChangelog>;

@Schema({ timestamps: true, collection: 'experiment_changelog' })
export class ExperimentChangelog {
  @Prop({ type: Types.ObjectId, ref: 'Experiment', required: true })
  experimentId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId?: Types.ObjectId;

  @Prop({ required: true })
  action: string;

  @Prop({ type: Object })
  changes?: any;

  @Prop()
  comment?: string;

  @Prop({ type: Object })
  metadata?: any;
}

export const ExperimentChangelogSchema =
  SchemaFactory.createForClass(ExperimentChangelog);

ExperimentChangelogSchema.index({ experimentId: 1, createdAt: -1 });
ExperimentChangelogSchema.index({ userId: 1, createdAt: -1 });
