import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type GuardrailEventDocument = HydratedDocument<GuardrailEvent>;

@Schema({ timestamps: true, collection: 'guardrail_events' })
export class GuardrailEvent {
  @Prop({ type: Types.ObjectId, ref: 'Experiment', required: true })
  experimentId: Types.ObjectId;

  @Prop({ required: true })
  metricKey: string;

  @Prop({ required: true })
  threshold: number;

  @Prop({ required: true })
  actualValue: number;

  @Prop({ required: true })
  windowMinutes: number;

  @Prop({ enum: ['pause', 'notify', 'rollback'], required: true })
  action: string;

  @Prop({ required: true })
  triggeredAt: Date;

  @Prop({ required: true })
  windowStart: Date;

  @Prop({ required: true })
  windowEnd: Date;
}

export const GuardrailEventSchema =
  SchemaFactory.createForClass(GuardrailEvent);

GuardrailEventSchema.index({ experimentId: 1, createdAt: -1 });
GuardrailEventSchema.index({ metricKey: 1, triggeredAt: -1 });
