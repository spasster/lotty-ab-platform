import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ExperimentSnapshotDocument = HydratedDocument<ExperimentSnapshot>;

@Schema({ timestamps: true, collection: 'experiment_snapshots' })
export class ExperimentSnapshot {
  @Prop({ type: Types.ObjectId, ref: 'Experiment', required: true })
  experimentId: Types.ObjectId;

  @Prop({ required: true })
  version: number;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  snapshot: Record<string, unknown>;
}

export const ExperimentSnapshotSchema =
  SchemaFactory.createForClass(ExperimentSnapshot);

ExperimentSnapshotSchema.index({ experimentId: 1, version: -1 });
ExperimentSnapshotSchema.index(
  { experimentId: 1, version: 1 },
  { unique: true },
);
