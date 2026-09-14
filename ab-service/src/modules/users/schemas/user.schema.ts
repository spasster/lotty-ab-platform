import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop()
  name?: string;

  @Prop({
    enum: ['admin', 'approver', 'experimenter', 'viewer'],
    default: 'experimenter',
  })
  role: string;

  @Prop({ type: Types.ObjectId, ref: 'Team' })
  teamId?: Types.ObjectId;

  @Prop({ default: 'active' })
  status: string;

  @Prop({ type: Object })
  notificationSettings?: {
    telegram?: {
      chatId?: string;
      enabled: boolean;
    };
    email?: {
      address?: string;
      enabled: boolean;
    };
  };

  @Prop()
  telegramToken?: string;

  @Prop()
  telegramTokenExpiry?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index({ email: 1 });
UserSchema.index({ telegramToken: 1 });
