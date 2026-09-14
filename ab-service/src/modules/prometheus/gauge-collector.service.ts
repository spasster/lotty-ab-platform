import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Cron } from '@nestjs/schedule';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Gauge } from 'prom-client';
import {
  Experiment,
  ExperimentDocument,
} from '../experiments/schemas/experiment.schema';
import {
  ExperimentVariant,
  ExperimentVariantDocument,
} from '../experiments/schemas/experiment-variant.schema';
import {
  Decision,
  DecisionDocument,
} from '../decisions/schemas/decision.schema';
import {
  SubjectCooldown,
  SubjectCooldownDocument,
} from '../decisions/schemas/subject-cooldown.schema';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import {
  ACTIVE_EXPERIMENTS,
  USERS_ON_COOLDOWN,
  EXPERIMENT_DECISIONS_PER_VARIANT,
  EXPERIMENT_EVENTS_PER_TYPE,
  EXPERIMENT_ATTRIBUTION_RATE,
  EXPERIMENT_TRAFFIC_SKEW,
} from './metrics.providers';

@Injectable()
export class GaugeCollectorService {
  private readonly logger = new Logger(GaugeCollectorService.name);

  constructor(
    @InjectModel(Experiment.name)
    private readonly experimentModel: Model<ExperimentDocument>,
    @InjectModel(ExperimentVariant.name)
    private readonly variantModel: Model<ExperimentVariantDocument>,
    @InjectModel(Decision.name)
    private readonly decisionModel: Model<DecisionDocument>,
    @InjectModel(SubjectCooldown.name)
    private readonly cooldownModel: Model<SubjectCooldownDocument>,
    private readonly clickhouse: ClickHouseService,
    @InjectMetric(ACTIVE_EXPERIMENTS)
    private readonly activeExperimentsGauge: Gauge<string>,
    @InjectMetric(USERS_ON_COOLDOWN)
    private readonly usersOnCooldownGauge: Gauge<string>,
    @InjectMetric(EXPERIMENT_DECISIONS_PER_VARIANT)
    private readonly decisionsPerVariantGauge: Gauge<string>,
    @InjectMetric(EXPERIMENT_EVENTS_PER_TYPE)
    private readonly eventsPerTypeGauge: Gauge<string>,
    @InjectMetric(EXPERIMENT_ATTRIBUTION_RATE)
    private readonly attributionRateGauge: Gauge<string>,
    @InjectMetric(EXPERIMENT_TRAFFIC_SKEW)
    private readonly trafficSkewGauge: Gauge<string>,
  ) {}

  @Cron('*/30 * * * * *')
  async collectGauges(): Promise<void> {
    try {
      const activeCount = await this.experimentModel.countDocuments({
        status: 'running',
      });
      this.activeExperimentsGauge.set(activeCount);

      const cooldownCount = await this.cooldownModel.countDocuments({
        cooldownUntil: { $gt: new Date() },
      });
      this.usersOnCooldownGauge.set(cooldownCount);

      await this.collectExperimentInsightGauges();
    } catch (error) {
      this.logger.error('Error collecting gauge metrics', error?.stack);
    }
  }

  private async collectExperimentInsightGauges(): Promise<void> {
    const runningExperiments = await this.experimentModel
      .find({ status: 'running' })
      .lean()
      .exec();

    // Reset gauges before repopulating so stale labels don't persist
    this.decisionsPerVariantGauge.reset();
    this.eventsPerTypeGauge.reset();
    this.attributionRateGauge.reset();
    this.trafficSkewGauge.reset();

    for (const experiment of runningExperiments) {
      try {
        await this.collectForExperiment(experiment as ExperimentDocument);
      } catch (err) {
        this.logger.warn(
          `Failed collecting insight gauges for experiment ${String(experiment._id)}`,
          err?.stack,
        );
      }
    }
  }

  private async collectForExperiment(
    experiment: ExperimentDocument,
  ): Promise<void> {
    const expId = experiment._id.toString();
    const flagKey = experiment.flagKey;

    const variants = await this.variantModel
      .find({ experimentId: experiment._id })
      .lean()
      .exec();

    if (!variants.length) return;

    // --- Decisions per variant ---
    const decisionAgg = await this.decisionModel.aggregate<{
      _id: string;
      count: number;
    }>([
      { $match: { experimentId: experiment._id, source: 'experiment' } },
      { $group: { _id: '$variantId', count: { $sum: 1 } } },
    ]);

    const decisionsByVariant = new Map<string, number>();
    let totalDecisions = 0;
    for (const row of decisionAgg) {
      const count = row.count;
      decisionsByVariant.set(row._id?.toString() ?? '', count);
      totalDecisions += count;
    }

    const totalWeight = variants.reduce((s, v) => s + v.weight, 0);

    for (const variant of variants) {
      const vid = variant._id.toString();
      const count = decisionsByVariant.get(vid) ?? 0;

      this.decisionsPerVariantGauge.set(
        {
          experimentId: expId,
          variantId: vid,
          variantName: variant.name,
          flagKey,
        },
        count,
      );

      // Traffic skew: deviation from expected percentage
      const expectedPct =
        totalWeight > 0 ? (variant.weight / totalWeight) * 100 : 0;
      const actualPct = totalDecisions > 0 ? (count / totalDecisions) * 100 : 0;
      const skew = Math.abs(actualPct - expectedPct);
      this.trafficSkewGauge.set(
        { experimentId: expId, variantId: vid, flagKey },
        Math.round(skew * 100) / 100,
      );
    }

    // --- Events per type ---
    const allDecisionIds = await this.decisionModel
      .find({ experimentId: experiment._id, source: 'experiment' })
      .select('decisionId')
      .lean()
      .exec()
      .then((docs) => docs.map((d) => d.decisionId));

    if (allDecisionIds.length > 0) {
      const { byType, total } =
        await this.clickhouse.countEventsByDecisionIds(allDecisionIds);

      for (const [eventType, count] of Object.entries(byType)) {
        this.eventsPerTypeGauge.set(
          { experimentId: expId, flagKey, event_type: eventType },
          count,
        );
      }

      // Attribution rate: events with a prior impression / total events
      const impressionCount = byType['impression'] ?? 0;
      const nonImpressionTotal = total - impressionCount;
      const attributionRate =
        nonImpressionTotal > 0
          ? Math.min(impressionCount / nonImpressionTotal, 1)
          : 1;
      this.attributionRateGauge.set(
        { experimentId: expId, flagKey },
        Math.round(attributionRate * 1000) / 1000,
      );
    } else {
      this.attributionRateGauge.set({ experimentId: expId, flagKey }, 1);
    }
  }
}
