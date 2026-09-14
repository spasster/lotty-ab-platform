import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export type SystemSettingsDocument = HydratedDocument<SystemSettings>;

export interface UserProtectionConfig {
  maxConcurrentExperiments: number;
  cooldownTrigger: number;
  cooldownWindowDays: number;
  cooldownDurationDays: number;
  enabled: boolean;
}

@Schema({ timestamps: true, collection: 'system_settings' })
export class SystemSettings {
  @Prop({ required: true, unique: true })
  key: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  config: UserProtectionConfig;
}

export const SystemSettingsSchema =
  SchemaFactory.createForClass(SystemSettings);

SystemSettingsSchema.index({ key: 1 }, { unique: true });
