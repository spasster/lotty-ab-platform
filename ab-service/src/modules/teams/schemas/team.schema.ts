import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type TeamDocument = HydratedDocument<Team>;

@Schema({ timestamps: true, collection: 'teams' })
export class Team {
  @Prop({ required: true })
  name: string;

  @Prop()
  description?: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  approverIds: Types.ObjectId[];

  @Prop({ required: true, default: 1, min: 1 })
  minApprovals: number;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  memberIds: Types.ObjectId[];

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  ownerId: Types.ObjectId;

  @Prop({ enum: ['active', 'inactive'], default: 'active' })
  status: string;

  @Prop()
  notificationChannelId?: string;

  @Prop({ enum: ['telegram'] })
  notificationChannelType?: 'telegram';
}

export const TeamSchema = SchemaFactory.createForClass(Team);

TeamSchema.index({ name: 1 });
TeamSchema.index({ memberIds: 1 });
TeamSchema.index({ approverIds: 1 });
