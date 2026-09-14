import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SubjectCooldownDocument = HydratedDocument<SubjectCooldown>;

@Schema({ timestamps: true, collection: 'subject_cooldowns' })
export class SubjectCooldown {
  @Prop({ required: true, unique: true })
  subjectId: string;

  @Prop({ default: 0 })
  enrollmentCount: number;

  @Prop({ type: Date, default: () => new Date() })
  windowStartedAt: Date;

  @Prop({ type: Date, default: null })
  cooldownUntil: Date | null;

  @Prop({ type: Date, default: null })
  lastEnrollmentAt: Date | null;
}

export const SubjectCooldownSchema =
  SchemaFactory.createForClass(SubjectCooldown);

SubjectCooldownSchema.index({ subjectId: 1 }, { unique: true });
SubjectCooldownSchema.index({ cooldownUntil: 1 });
