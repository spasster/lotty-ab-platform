import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type EventTypeDocument = HydratedDocument<EventType>;

export const EVENT_TYPE_STATUS_VALUES = ['active', 'archived'] as const;
export type EventTypeStatus = (typeof EVENT_TYPE_STATUS_VALUES)[number];

@Schema({ timestamps: true, collection: 'event_types' })
export class EventType {
  @Prop({ required: true, unique: true })
  key: string;

  @Prop({ required: true })
  name: string;

  @Prop({ default: null })
  description?: string;

  @Prop({ type: [String], default: [] })
  requiredFields: string[];

  @Prop({ default: false })
  requiresExposure: boolean;

  @Prop({ default: 'active', type: String, enum: EVENT_TYPE_STATUS_VALUES })
  status: EventTypeStatus;
}

export const EventTypeSchema = SchemaFactory.createForClass(EventType);

EventTypeSchema.index({ key: 1 }, { unique: true });
EventTypeSchema.index({ status: 1 });
