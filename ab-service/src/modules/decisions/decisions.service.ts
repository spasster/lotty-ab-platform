import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuid } from 'uuid';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Counter, Histogram } from 'prom-client';
import { Decision, DecisionDocument } from './schemas/decision.schema';
import { DecideRequestDto } from './dto/decide-request.dto';
import { DecisionResponse } from './interfaces/decision-response.interface';
import { isInSegment, assignVariant } from './utils/hashing.util';
import { FlagsService } from '../flags/flags.service';
import { ExperimentsService } from '../experiments/experiments.service';
import { SystemService } from '../system/system.service';
import { SubjectProtectionService } from './subject-protection.service';
import { DecideCacheService } from './decide-cache.service';
import { TargetingDslService } from '../targeting-dsl/targeting-dsl.service';
import {
  DECISIONS_TOTAL,
  DECIDE_DURATION,
  PROTECTION_BLOCKED_TOTAL,
} from '../prometheus/metrics.providers';
import type { FeatureFlagDocument } from '../flags/schemas/feature-flag.schema';
import type { ExperimentDocument } from '../experiments/schemas/experiment.schema';
import type { ExperimentVariantDocument } from '../experiments/schemas/experiment-variant.schema';

@Injectable()
export class DecisionsService {
  constructor(
    @InjectModel(Decision.name)
    private readonly decisionModel: Model<DecisionDocument>,
    private readonly flagsService: FlagsService,
    private readonly experimentsService: ExperimentsService,
    private readonly systemService: SystemService,
    private readonly protectionService: SubjectProtectionService,
    private readonly decideCacheService: DecideCacheService,
    private readonly targetingDslService: TargetingDslService,
    @InjectMetric(DECISIONS_TOTAL)
    private readonly decisionsTotal: Counter<string>,
    @InjectMetric(DECIDE_DURATION)
    private readonly decideDuration: Histogram<string>,
    @InjectMetric(PROTECTION_BLOCKED_TOTAL)
    private readonly protectionBlocked: Counter<string>,
  ) {}

  async decide(
    request: DecideRequestDto,
  ): Promise<{ decisions: DecisionResponse[] }> {
    const attributes = request.attributes ?? {};
    const decisions: DecisionResponse[] = [];

    for (const flagKey of request.flagKeys) {
      const decision = await this.decideSingleFlag(
        request.subjectId,
        attributes,
        flagKey,
      );
      decisions.push(decision);
    }

    return { decisions };
  }

  async decideSingleFlag(
    subjectId: string,
    attributes: Record<string, unknown>,
    flagKey: string,
  ): Promise<DecisionResponse> {
    const stopTimer = this.decideDuration.startTimer();

    try {
      const ttl = this.decideCacheService.ttlSeconds;
      if (ttl > 0) {
        let cached: DecisionResponse | null = null;
        try {
          cached = await this.decideCacheService.get(
            subjectId,
            flagKey,
            attributes,
          );
        } catch {
          /* treat as cache miss and fall through */
        }
        if (cached) return cached;
      }
      const response = await this._decideSingleFlagInner(
        subjectId,
        attributes,
        flagKey,
      );
      if (ttl > 0) {
        await this.decideCacheService.set(
          subjectId,
          flagKey,
          attributes,
          response,
          ttl,
        );
      }
      return response;
    } finally {
      stopTimer();
    }
  }

  private async _decideSingleFlagInner(
    subjectId: string,
    attributes: Record<string, unknown>,
    flagKey: string,
  ): Promise<DecisionResponse> {
    const flag = await this.flagsService.findByKey(flagKey);

    // Get protection config
    const protectionConfig = await this.systemService.getProtectionConfig();

    if (!protectionConfig.enabled) {
      // Protection disabled → use original logic
      return this.decideSingleFlagOriginal(
        subjectId,
        attributes,
        flagKey,
        flag,
      );
    }

    // 1. Check cooldown
    if (await this.protectionService.isOnCooldown(subjectId)) {
      this.protectionBlocked.inc({ reason: 'cooldown' });
      return this.createDefaultDecision(subjectId, flag);
    }

    // 2. Check quota
    const freeSlots = await this.protectionService.getAvailableSlots(
      subjectId,
      protectionConfig.maxConcurrentExperiments,
    );

    if (freeSlots <= 0) {
      this.protectionBlocked.inc({ reason: 'quota' });
      return this.createDefaultDecision(subjectId, flag);
    }

    // 3. Get experiments that actually issue values (only running; paused does not issue — per TZ 2.5)
    const allActive =
      await this.experimentsService.getActiveExperiments(flagKey);
    const experiments = allActive.filter((e) => e.status === 'running');

    if (!experiments.length) {
      return this.createDefaultDecision(subjectId, flag);
    }

    // 4. Filter applicable experiments (targeting + traffic + not already enrolled)
    const applicable: ExperimentDocument[] = [];

    for (const experiment of experiments) {
      // Check targeting
      if (experiment.targetingExpression) {
        if (
          !this.targetingDslService.evaluate(
            experiment.targetingExpression,
            attributes,
          )
        ) {
          continue;
        }
      }

      // Check traffic allocation
      if (
        !isInSegment(
          subjectId,
          experiment._id.toString(),
          experiment.trafficAllocation,
        )
      ) {
        continue;
      }

      // Check if already enrolled
      if (
        await this.protectionService.isAlreadyEnrolled(
          subjectId,
          experiment._id,
        )
      ) {
        // Already enrolled - return existing assignment
        const variants = await this.experimentsService.getVariants(
          experiment._id.toString(),
        );

        // Check if rolled back
        if ((experiment as any).rolledBack) {
          const controlVariant = variants.find((v) => v.isControl);
          if (controlVariant) {
            return this.createExperimentDecision(
              subjectId,
              flag,
              experiment,
              controlVariant,
            );
          }
        }

        const variant = assignVariant(
          subjectId,
          experiment._id.toString(),
          variants,
        );

        return this.createExperimentDecision(
          subjectId,
          flag,
          experiment,
          variant,
        );
      }

      applicable.push(experiment);
    }

    if (applicable.length === 0) {
      return this.createDefaultDecision(subjectId, flag);
    }

    // 5. Select top experiments by priority
    const topExperiments = this.protectionService.selectTopExperiments(
      applicable,
      freeSlots,
      subjectId,
    );

    if (topExperiments.length === 0) {
      return this.createDefaultDecision(subjectId, flag);
    }

    // 6. Assign variant for the top experiment
    const experiment = topExperiments[0];
    const variants = await this.experimentsService.getVariants(
      experiment._id.toString(),
    );

    // Check if rolled back
    if ((experiment as any).rolledBack) {
      const controlVariant = variants.find((v) => v.isControl);
      if (controlVariant) {
        // Don't record enrollment for rollback
        return this.createExperimentDecision(
          subjectId,
          flag,
          experiment,
          controlVariant,
        );
      }
    }

    const variant = assignVariant(
      subjectId,
      experiment._id.toString(),
      variants,
    );

    // 7. Create decision
    const decision = await this.createExperimentDecision(
      subjectId,
      flag,
      experiment,
      variant,
    );

    // 8. Record enrollment (updates cooldown tracking)
    await this.protectionService.recordEnrollment(
      subjectId,
      experiment._id,
      protectionConfig,
    );

    return decision;
  }

  /**
   * Original decision logic without protection (used when protection is disabled)
   */
  private async decideSingleFlagOriginal(
    subjectId: string,
    attributes: Record<string, unknown>,
    flagKey: string,
    flag: FeatureFlagDocument,
  ): Promise<DecisionResponse> {
    // Only running experiments issue values; paused returns default (TZ 2.5)
    const allActive =
      await this.experimentsService.getActiveExperiments(flagKey);
    const experiments = allActive.filter((e) => e.status === 'running');

    if (!experiments.length) {
      return this.createDefaultDecision(subjectId, flag);
    }

    for (const experiment of experiments) {
      if (experiment.targetingExpression) {
        if (
          !this.targetingDslService.evaluate(
            experiment.targetingExpression,
            attributes,
          )
        ) {
          continue;
        }
      }

      if (
        !isInSegment(
          subjectId,
          experiment._id.toString(),
          experiment.trafficAllocation,
        )
      ) {
        continue;
      }

      const variants = await this.experimentsService.getVariants(
        experiment._id.toString(),
      );

      if ((experiment as any).rolledBack) {
        const controlVariant = variants.find((v) => v.isControl);
        if (controlVariant) {
          return this.createExperimentDecision(
            subjectId,
            flag,
            experiment,
            controlVariant,
          );
        }
      }

      const variant = assignVariant(
        subjectId,
        experiment._id.toString(),
        variants,
      );

      return this.createExperimentDecision(
        subjectId,
        flag,
        experiment,
        variant,
      );
    }

    return this.createDefaultDecision(subjectId, flag);
  }

  async createDefaultDecision(
    subjectId: string,
    flag: FeatureFlagDocument,
  ): Promise<DecisionResponse> {
    const decisionId = `dec_${uuid()}`;

    await this.decisionModel.create({
      decisionId,
      subjectId,
      flagKey: flag.key,
      value: flag.defaultValue,
      source: 'default',
    });

    this.decisionsTotal.inc({ source: 'default', flagKey: flag.key });

    return {
      flagKey: flag.key,
      value: flag.defaultValue,
      decisionId,
      source: 'default',
    };
  }

  async createExperimentDecision(
    subjectId: string,
    flag: FeatureFlagDocument,
    experiment: ExperimentDocument,
    variant: ExperimentVariantDocument,
  ): Promise<DecisionResponse> {
    const decisionId = `dec_${uuid()}`;

    await this.decisionModel.create({
      decisionId,
      subjectId,
      flagKey: flag.key,
      value: variant.value,
      source: 'experiment',
      experimentId: experiment._id,
      variantId: variant._id,
    });

    this.decisionsTotal.inc({ source: 'experiment', flagKey: flag.key });

    return {
      flagKey: flag.key,
      value: variant.value,
      decisionId,
      source: 'experiment',
      experimentId: experiment._id.toString(),
      variantId: variant._id.toString(),
      variantName: variant.name,
    };
  }
}
