import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  SystemSettings,
  SystemSettingsDocument,
  UserProtectionConfig,
} from './schemas/system-settings.schema';
import { UpdateUserProtectionDto } from './dto/update-system-settings.dto';

const DEFAULT_USER_PROTECTION: UserProtectionConfig = {
  maxConcurrentExperiments: 3,
  cooldownTrigger: 5,
  cooldownWindowDays: 30,
  cooldownDurationDays: 7,
  enabled: true,
};

export interface LearningPolicyConfig {
  requireLearningBeforeComplete: boolean;
}

const DEFAULT_LEARNING_POLICY: LearningPolicyConfig = {
  requireLearningBeforeComplete: false,
};

@Injectable()
export class SystemService {
  constructor(
    @InjectModel(SystemSettings.name)
    private readonly settingsModel: Model<SystemSettingsDocument>,
  ) {}

  async getProtectionConfig(): Promise<UserProtectionConfig> {
    const settings = await this.settingsModel
      .findOne({ key: 'user_protection' })
      .exec();

    if (!settings) {
      return DEFAULT_USER_PROTECTION;
    }

    return settings.config;
  }

  async updateProtectionConfig(
    dto: UpdateUserProtectionDto,
  ): Promise<UserProtectionConfig> {
    const current = await this.getProtectionConfig();

    const updated: UserProtectionConfig = {
      maxConcurrentExperiments:
        dto.maxConcurrentExperiments ?? current.maxConcurrentExperiments,
      cooldownTrigger: dto.cooldownTrigger ?? current.cooldownTrigger,
      cooldownWindowDays: dto.cooldownWindowDays ?? current.cooldownWindowDays,
      cooldownDurationDays:
        dto.cooldownDurationDays ?? current.cooldownDurationDays,
      enabled: dto.enabled ?? current.enabled,
    };

    await this.settingsModel.updateOne(
      { key: 'user_protection' },
      { $set: { config: updated } },
      { upsert: true },
    );

    return updated;
  }

  async getLearningPolicy(): Promise<LearningPolicyConfig> {
    const doc = await this.settingsModel
      .findOne({ key: 'learning_policy' })
      .exec();
    if (!doc?.config) return DEFAULT_LEARNING_POLICY;
    const cfg = doc.config as unknown as LearningPolicyConfig;
    if (!cfg || typeof cfg.requireLearningBeforeComplete !== 'boolean') {
      return DEFAULT_LEARNING_POLICY;
    }
    return cfg;
  }

  async seedDefaultSettings(): Promise<void> {
    await this.settingsModel.updateOne(
      { key: 'user_protection' },
      {
        $setOnInsert: {
          key: 'user_protection',
          config: DEFAULT_USER_PROTECTION,
        },
      },
      { upsert: true },
    );
    await this.settingsModel.updateOne(
      { key: 'learning_policy' },
      {
        $setOnInsert: {
          key: 'learning_policy',
          config: DEFAULT_LEARNING_POLICY,
        },
      },
      { upsert: true },
    );
  }
}
