import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Model } from 'mongoose';
import { Counter } from 'prom-client';
import { Cron, CronExpression } from '@nestjs/schedule';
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
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationTriggers } from '../notifications/notification-triggers';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { EventsService } from '../events/events.service';
import { ATTRIBUTION_TOTAL } from '../prometheus/metrics.providers';

@Injectable()
export class DataQualityService {
  private readonly logger = new Logger(DataQualityService.name);

  constructor(
    @InjectModel(Experiment.name)
    private experimentModel: Model<ExperimentDocument>,
    @InjectModel(ExperimentVariant.name)
    private variantModel: Model<ExperimentVariantDocument>,
    @InjectModel(Decision.name)
    private decisionModel: Model<DecisionDocument>,
    private notificationsService: NotificationsService,
    private clickhouse: ClickHouseService,
    private eventsService: EventsService,
    @InjectMetric(ATTRIBUTION_TOTAL)
    private attributionTotal: Counter<string>,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async checkDataQuality() {
    this.logger.log('Checking data quality');

    const runningExperiments = await this.experimentModel.find({
      status: 'running',
    });

    for (const experiment of runningExperiments) {
      try {
        await this.checkRejectionRate(experiment);
        await this.checkTrafficBalance(experiment);
        await this.checkSufficientData(experiment);
      } catch (error) {
        this.logger.error(
          `Error checking data quality for experiment ${String(experiment._id)}`,
          error?.stack,
        );
      }
    }
  }

  private async checkRejectionRate(
    experiment: ExperimentDocument,
  ): Promise<void> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const decisions = await this.decisionModel.find({
      experimentId: experiment._id,
      createdAt: { $gte: oneDayAgo },
    });

    if (decisions.length === 0) return;

    const decisionIds = decisions.map((d) => d.decisionId);

    const { total } =
      await this.clickhouse.countEventsByDecisionIds(decisionIds);
    if (total === 0) return;

    const exposureRequiringTypes =
      await this.eventsService.getExposureRequiringTypes();
    const unattributed = await this.clickhouse.countUnattributedEvents(
      decisionIds,
      Array.from(exposureRequiringTypes),
    );

    this.attributionTotal.inc({ status: 'attributed' }, total - unattributed);
    this.attributionTotal.inc({ status: 'unattributed' }, unattributed);

    const rejectionRate = unattributed / total;

    if (rejectionRate > 0.1) {
      await this.notificationsService.send({
        type: NotificationTriggers.HIGH_REJECTION_RATE,
        severity: 'warning',
        title: 'High Event Rejection Rate',
        message: `
Experiment: "${experiment.name}"
Unattributed events: ${(rejectionRate * 100).toFixed(1)}%

Possible causes:
- Impression events not being sent
- Integration issues
        `.trim(),
        data: {
          experimentId: experiment._id.toString(),
          rejectionRate,
        },
        ownerId: experiment.ownerId?.toString(),
      });
    }
  }

  private async checkTrafficBalance(
    experiment: ExperimentDocument,
  ): Promise<void> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const decisions = await this.decisionModel.aggregate([
      {
        $match: {
          experimentId: experiment._id,
          createdAt: { $gte: oneDayAgo },
        },
      },
      {
        $group: {
          _id: '$variantId',
          count: { $sum: 1 },
        },
      },
    ]);

    if (decisions.length < 2) return;

    const variants = await this.variantModel.find({
      experimentId: experiment._id,
    });

    const expectedWeights: Record<string, number> = {};
    for (const variant of variants) {
      expectedWeights[variant._id.toString()] = variant.weight;
    }

    const totalDecisions = decisions.reduce((sum, d) => sum + d.count, 0);

    for (const decision of decisions) {
      const variantId = decision._id.toString();
      const actualPercent = (decision.count / totalDecisions) * 100;
      const expectedPercent = expectedWeights[variantId];

      if (!expectedPercent) continue;

      const deviation = Math.abs(actualPercent - expectedPercent);

      if (deviation > 5) {
        await this.notificationsService.send({
          type: NotificationTriggers.TRAFFIC_IMBALANCE,
          severity: 'warning',
          title: 'Traffic Imbalance Detected',
          message: `
Experiment: "${experiment.name}"
Variant ${variantId}: ${actualPercent.toFixed(1)}% (expected ${expectedPercent}%)

Possible cause: hashing issues
          `.trim(),
          data: {
            experimentId: experiment._id.toString(),
            variantId,
            actualPercent,
            expectedPercent,
          },
          ownerId: experiment.ownerId?.toString(),
        });
      }
    }
  }

  private async checkSufficientData(
    experiment: ExperimentDocument,
  ): Promise<void> {
    const decisions = await this.decisionModel.countDocuments({
      experimentId: experiment._id,
    });

    const minSamples = 1000;

    if (decisions < minSamples && experiment.startedAt) {
      const daysSinceStart = Math.floor(
        (Date.now() - experiment.startedAt.getTime()) / (1000 * 60 * 60 * 24),
      );

      if (daysSinceStart >= 7) {
        await this.notificationsService.send({
          type: NotificationTriggers.INSUFFICIENT_DATA,
          severity: 'warning',
          title: 'Insufficient Data',
          message: `
Experiment: "${experiment.name}"
Decisions collected: ${decisions} (minimum ${minSamples})
Days running: ${daysSinceStart}

Recommendation: increase traffic allocation or check integration
          `.trim(),
          data: {
            experimentId: experiment._id.toString(),
            decisions,
            minSamples,
            daysSinceStart,
          },
          ownerId: experiment.ownerId?.toString(),
        });
      }
    }
  }
}
