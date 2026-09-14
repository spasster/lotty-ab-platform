import {
  Injectable,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Metric, MetricDocument } from './schemas/metric.schema';
import { CreateMetricDto } from './dto/create-metric.dto';

const SEED_METRICS: Array<Record<string, unknown>> = [
  {
    key: 'impressions',
    name: 'Impressions',
    description: 'Количество показов',
    category: 'engagement',
    tags: ['core'],
    numeratorEvent: 'impression',
    aggregation: 'count',
    unit: 'count',
    isCoreMetric: true,
    higherIsBetter: true,
    status: 'active',
  },
  {
    key: 'clicks',
    name: 'Clicks',
    description: 'Количество кликов',
    category: 'engagement',
    tags: ['core'],
    numeratorEvent: 'click',
    aggregation: 'count',
    unit: 'count',
    isCoreMetric: false,
    higherIsBetter: true,
    status: 'active',
  },
  {
    key: 'ctr',
    name: 'Click-Through Rate',
    description: 'Click-through rate (клики / показы)',
    category: 'engagement',
    tags: ['core', 'primary'],
    numeratorEvent: 'click',
    denominatorEvent: 'impression',
    aggregation: 'rate',
    unit: 'percent',
    isCoreMetric: false,
    higherIsBetter: true,
    typicalRange: { min: 0, max: 0.2 },
    status: 'active',
  },
  {
    key: 'conversion',
    name: 'Conversion Rate',
    description: 'Конверсия (покупки / показы)',
    category: 'conversion',
    tags: ['primary', 'revenue'],
    numeratorEvent: 'purchase',
    denominatorEvent: 'impression',
    aggregation: 'rate',
    unit: 'percent',
    higherIsBetter: true,
    typicalRange: { min: 0, max: 0.1 },
    status: 'active',
  },
  {
    key: 'revenue_per_user',
    name: 'Revenue per User',
    description: 'Выручка на пользователя',
    category: 'revenue',
    tags: ['conversion', 'revenue'],
    numeratorEvent: 'purchase',
    aggregation: 'avg',
    unit: 'currency',
    calculationConfig: { field: 'amount' },
    higherIsBetter: true,
    status: 'active',
  },
  {
    key: 'error_rate',
    name: 'Error Rate',
    description: 'Доля ошибок (ошибки / показы)',
    category: 'quality',
    tags: ['guardrail', 'stability'],
    numeratorEvent: 'error',
    denominatorEvent: 'impression',
    aggregation: 'rate',
    unit: 'percent',
    higherIsBetter: false,
    canBeGuardrail: true,
    defaultThreshold: 5,
    status: 'active',
  },
  {
    key: 'latency_p95',
    name: '95th Percentile Latency',
    description: '95-й перцентиль задержки',
    category: 'performance',
    tags: ['guardrail', 'speed'],
    aggregation: 'percentile',
    unit: 'milliseconds',
    calculationConfig: { percentile: 95, field: 'properties.duration' },
    higherIsBetter: false,
    canBeGuardrail: true,
    defaultThreshold: 2000,
    status: 'active',
  },
];

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  constructor(
    @InjectModel(Metric.name)
    private readonly metricModel: Model<MetricDocument>,
  ) {}

  async create(dto: CreateMetricDto): Promise<MetricDocument> {
    const existing = await this.metricModel.findOne({ key: dto.key }).exec();
    if (existing) {
      throw new ConflictException(
        `Metric with key "${dto.key}" already exists`,
      );
    }
    return this.metricModel.create({
      key: dto.key,
      name: dto.name,
      description: dto.description,
      category: dto.category,
      tags: dto.tags,
      numeratorEvent: dto.numeratorEvent,
      denominatorEvent: dto.denominatorEvent,
      aggregation: dto.aggregation,
      calculationConfig: dto.calculationConfig ?? {},
      eventFilter: dto.eventFilter,
      unit: dto.unit,
      isCoreMetric: dto.isCoreMetric ?? false,
      typicalRange: dto.typicalRange,
      higherIsBetter: dto.higherIsBetter ?? true,
      canBeGuardrail: dto.canBeGuardrail ?? false,
      defaultThreshold: dto.defaultThreshold,
      status: 'active',
    });
  }

  async findAll(): Promise<MetricDocument[]> {
    return this.metricModel.find({ status: 'active' }).sort({ key: 1 }).exec();
  }

  async findByKey(key: string): Promise<MetricDocument> {
    const metric = await this.metricModel.findOne({ key, status: 'active' });
    if (!metric) {
      throw new NotFoundException(`Metric with key "${key}" not found`);
    }
    return metric;
  }

  async getByCategory(category: string): Promise<MetricDocument[]> {
    return this.metricModel
      .find({ category, status: 'active' })
      .sort({ key: 1 })
      .exec();
  }

  async getCoreMetrics(): Promise<MetricDocument[]> {
    return this.metricModel
      .find({ isCoreMetric: true, status: 'active' })
      .sort({ key: 1 })
      .exec();
  }

  async getGuardrailMetrics(): Promise<MetricDocument[]> {
    return this.metricModel
      .find({ canBeGuardrail: true, status: 'active' })
      .sort({ key: 1 })
      .exec();
  }

  async seedMetrics(): Promise<void> {
    for (const seed of SEED_METRICS) {
      await this.metricModel.updateOne(
        { key: seed.key as string },
        { $set: seed },
        { upsert: true },
      );
    }
    this.logger.log('Metrics seeded with categories');
  }
}
