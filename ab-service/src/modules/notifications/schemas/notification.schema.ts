import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type NotificationDocument = HydratedDocument<Notification>;

@Schema({ timestamps: true, collection: 'notifications' })
export class Notification {
  @Prop({ required: true })
  type: string;

  @Prop({ enum: ['info', 'warning', 'critical'], default: 'info' })
  severity: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  message: string;

  @Prop({ type: Object })
  data?: any;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }] })
  recipientIds: Types.ObjectId[];

  @Prop({ type: Object })
  deliveryStatus: {
    telegram?: { sent: boolean; sentAt?: Date; error?: string };
    email?: { sent: boolean; sentAt?: Date; error?: string };
  };

  @Prop({ default: false })
  read: boolean;

  @Prop()
  readAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

NotificationSchema.index({ recipientIds: 1, createdAt: -1 });
NotificationSchema.index({ type: 1, createdAt: -1 });
