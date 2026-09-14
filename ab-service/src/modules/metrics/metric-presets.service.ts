import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  MetricPreset,
  MetricPresetDocument,
} from './schemas/metric-preset.schema';

const SEED_PRESETS: Array<{
  key: string;
  name: string;
  description?: string;
  category?: string;
  metrics: Array<{
    metricKey: string;
    isPrimary?: boolean;
    isGuardrail?: boolean;
    threshold?: number;
    action?: string;
    windowMinutes?: number;
  }>;
}> = [
  {
    key: 'standard_engagement',
    name: 'Standard Engagement',
    description: 'Базовые метрики для UI экспериментов',
    category: 'ui_experiment',
    metrics: [
      { metricKey: 'ctr', isPrimary: true },
      { metricKey: 'clicks' },
      {
        metricKey: 'error_rate',
        isGuardrail: true,
        threshold: 5,
        action: 'pause',
        windowMinutes: 10,
      },
    ],
  },
  {
    key: 'ecommerce_checkout',
    name: 'E-commerce Checkout',
    description: 'Метрики для экспериментов в checkout flow',
    category: 'checkout',
    metrics: [
      { metricKey: 'conversion', isPrimary: true },
      { metricKey: 'revenue_per_user' },
      {
        metricKey: 'error_rate',
        isGuardrail: true,
        threshold: 3,
        action: 'pause',
        windowMinutes: 10,
      },
      {
        metricKey: 'latency_p95',
        isGuardrail: true,
        threshold: 2000,
        action: 'pause',
        windowMinutes: 10,
      },
    ],
  },
  {
    key: 'performance_test',
    name: 'Performance Test',
    description: 'Фокус на скорости и стабильности',
    category: 'performance',
    metrics: [
      { metricKey: 'latency_p95', isPrimary: true },
      {
        metricKey: 'error_rate',
        isGuardrail: true,
        threshold: 5,
        action: 'pause',
        windowMinutes: 5,
      },
    ],
  },
];

@Injectable()
export class MetricPresetsService {
  private readonly logger = new Logger(MetricPresetsService.name);

  constructor(
    @InjectModel(MetricPreset.name)
    private readonly presetModel: Model<MetricPresetDocument>,
  ) {}

  async seedPresets(): Promise<void> {
    for (const preset of SEED_PRESETS) {
      await this.presetModel.updateOne(
        { key: preset.key },
        { $set: { ...preset, status: 'active' } },
        { upsert: true },
      );
    }
    this.logger.log('Metric presets seeded');
  }

  async findByKey(key: string): Promise<MetricPresetDocument> {
    const preset = await this.presetModel.findOne({ key, status: 'active' });
    if (!preset) {
      throw new NotFoundException(`Metric preset with key "${key}" not found`);
    }
    return preset;
  }

  async findAll(): Promise<MetricPresetDocument[]> {
    return this.presetModel.find({ status: 'active' }).sort({ key: 1 }).exec();
  }
}
