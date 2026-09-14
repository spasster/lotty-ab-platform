import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Counter } from 'prom-client';
import {
  Experiment,
  ExperimentDocument,
} from '../experiments/schemas/experiment.schema';
import {
  ExperimentMetric,
  ExperimentMetricDocument,
} from '../experiments/schemas/experiment-metric.schema';
import {
  GuardrailEvent,
  GuardrailEventDocument,
} from './schemas/guardrail-event.schema';
import { ExperimentsService } from '../experiments/experiments.service';
import { ReportsService } from '../reports/reports.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationTriggers } from '../notifications/notification-triggers';
import { GUARDRAIL_TRIGGERS_TOTAL } from '../prometheus/metrics.providers';
import { MetricsService } from '../metrics/metrics.service';

@Injectable()
export class GuardrailsService {
  private readonly logger = new Logger(GuardrailsService.name);

  constructor(
    @InjectModel(Experiment.name)
    private readonly experimentModel: Model<ExperimentDocument>,
    @InjectModel(ExperimentMetric.name)
    private readonly experimentMetricModel: Model<ExperimentMetricDocument>,
    @InjectModel(GuardrailEvent.name)
    private readonly guardrailEventModel: Model<GuardrailEventDocument>,
    @Inject(forwardRef(() => ExperimentsService))
    private readonly experimentsService: ExperimentsService,
    private readonly reportsService: ReportsService,
    private readonly notificationsService: NotificationsService,
    private readonly metricsService: MetricsService,
    @InjectMetric(GUARDRAIL_TRIGGERS_TOTAL)
    private readonly guardrailTriggersTotal: Counter<string>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async checkGuardrails(): Promise<void> {
    this.logger.log('Checking guardrails');

    const runningExperiments = await this.experimentModel.find({
      status: 'running',
    });

    for (const experiment of runningExperiments) {
      const guardrails = await this.experimentMetricModel.find({
        experimentId: experiment._id,
        isGuardrail: true,
      });

      for (const guardrail of guardrails) {
        if (!guardrail.windowMinutes || !guardrail.threshold) {
          continue;
        }

        const windowStart = new Date(
          Date.now() - guardrail.windowMinutes * 60000,
        );
        const windowEnd = new Date();

        try {
          const metricValue = await this.calculateMetricForWindow(
            experiment._id.toString(),
            guardrail.metricKey,
            windowStart,
            windowEnd,
          );

          let valueForCompare = metricValue;
          try {
            const metricDef = await this.metricsService.findByKey(
              guardrail.metricKey,
            );
            if (
              metricDef.aggregation === 'rate' ||
              metricDef.unit === 'percent'
            ) {
              valueForCompare = metricValue * 100;
            }
          } catch {
            // Metric not found: use raw value for comparison
          }

          const thresholdExceeded = valueForCompare > guardrail.threshold;

          if (thresholdExceeded) {
            this.logger.warn(
              `Guardrail triggered: ${experiment.name} - ${guardrail.metricKey} = ${valueForCompare} > ${guardrail.threshold}`,
            );

            await this.triggerGuardrail(
              experiment,
              guardrail,
              valueForCompare,
              windowStart,
              windowEnd,
            );
          }
        } catch (error) {
          this.logger.error(
            `Error calculating guardrail metric for experiment ${String(experiment._id)}`,
            error?.stack,
          );
        }
      }
    }
  }

  private async calculateMetricForWindow(
    experimentId: string,
    metricKey: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<number> {
    // Use ReportsService to calculate metric for the window
    const report = await this.reportsService.generateReport(
      experimentId,
      windowStart,
      windowEnd,
    );

    // Aggregate metric value across all variants
    let totalValue = 0;
    let variantCount = 0;

    for (const variant of report.variants) {
      if (variant.metrics[metricKey] !== undefined) {
        const metricData = variant.metrics[metricKey];
        const value =
          typeof metricData === 'number' ? metricData : metricData.value;
        totalValue += value;
        variantCount++;
      }
    }

    // Return average across variants (or 0 if no data)
    return variantCount > 0 ? totalValue / variantCount : 0;
  }

  private async triggerGuardrail(
    experiment: ExperimentDocument,
    guardrail: ExperimentMetricDocument,
    actualValue: number,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<void> {
    this.guardrailTriggersTotal.inc({
      action: guardrail.action,
      metricKey: guardrail.metricKey,
    });

    // 1. Execute action
    if (guardrail.action === 'pause') {
      await this.experimentsService.pause(
        experiment._id.toString(),
        `Guardrail triggered: ${guardrail.metricKey} = ${actualValue} > ${guardrail.threshold}`,
      );
    } else if (guardrail.action === 'rollback') {
      await this.experimentsService.rollbackToControl(
        experiment._id.toString(),
        `Guardrail triggered: ${guardrail.metricKey} = ${actualValue} > ${guardrail.threshold}`,
      );
    }

    // 2. Record guardrail event
    await this.guardrailEventModel.create({
      experimentId: experiment._id,
      metricKey: guardrail.metricKey,
      threshold: guardrail.threshold,
      actualValue,
      windowMinutes: guardrail.windowMinutes,
      action: guardrail.action,
      triggeredAt: new Date(),
      windowStart,
      windowEnd,
    });

    // 3. Send notification (already sent by pause(), but send critical alert too)
    await this.notificationsService.send({
      type: NotificationTriggers.GUARDRAIL_TRIGGERED,
      severity: 'critical',
      title: '🚨 Guardrail Triggered!',
      message: `
Experiment: "${experiment.name}"
Metric: ${guardrail.metricKey}
Threshold: ${guardrail.threshold}
Actual: ${actualValue.toFixed(2)}
Action: ${guardrail.action}

Experiment has been auto-${guardrail.action === 'rollback' ? 'rolled back to control' : 'paused'}.
      `.trim(),
      data: {
        experimentId: experiment._id.toString(),
        metricKey: guardrail.metricKey,
        threshold: guardrail.threshold,
        actualValue,
        action: guardrail.action,
      },
      ownerId: experiment.ownerId?.toString(),
    });
  }

  async getTriggerCountForExperiment(experimentId: string): Promise<number> {
    if (!Types.ObjectId.isValid(experimentId)) return 0;
    return this.guardrailEventModel
      .countDocuments({ experimentId: new Types.ObjectId(experimentId) })
      .exec();
  }
}
