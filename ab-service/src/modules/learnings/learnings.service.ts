import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ExperimentLearning,
  ExperimentLearningDocument,
  LearningResult,
} from './schemas/experiment-learning.schema';
import { UpdateLearningDto } from './dto/update-learning.dto';
import { QueryLearningsDto } from './dto/query-learnings.dto';
import { GuardrailsService } from '../guardrails/guardrails.service';
import type { ExperimentDocument } from '../experiments/schemas/experiment.schema';
import type { ExperimentVariantDocument } from '../experiments/schemas/experiment-variant.schema';
import type { ExperimentMetricDocument } from '../experiments/schemas/experiment-metric.schema';
import type { CompleteExperimentDto } from '../experiments/dto/complete-experiment.dto';
import {
  ExperimentChangelog,
  ExperimentChangelogDocument,
} from '../experiments/schemas/experiment-changelog.schema';

@Injectable()
export class LearningsService {
  constructor(
    @InjectModel(ExperimentLearning.name)
    private readonly learningModel: Model<ExperimentLearningDocument>,
    @InjectModel(ExperimentChangelog.name)
    private readonly changelogModel: Model<ExperimentChangelogDocument>,
    private readonly guardrailsService: GuardrailsService,
  ) {}

  async createOrUpdateFromComplete(
    experiment: ExperimentDocument,
    variants: ExperimentVariantDocument[],
    metrics: ExperimentMetricDocument[],
    dto: CompleteExperimentDto,
    userId?: string,
  ): Promise<ExperimentLearningDocument> {
    const guardrailsSummary = metrics
      .filter((m) => m.isGuardrail)
      .map((m) => ({
        metricKey: m.metricKey,
        threshold: m.threshold ?? undefined,
        action: m.action ?? undefined,
      }));

    const primaryMetric = metrics.find((m) => m.isPrimary);
    const context = {
      flagKey: experiment.flagKey,
      tags: experiment.tags ?? [],
      targetingSummary:
        experiment.targetingSummary ??
        (experiment.targetingExpression
          ? String(experiment.targetingExpression).slice(0, 500)
          : undefined),
      platforms: experiment.platforms ?? undefined,
      countries: experiment.countries ?? undefined,
    };

    const payload = {
      experimentId: experiment._id,
      experimentName: experiment.name,
      hypothesis: experiment.hypothesis ?? undefined,
      primaryMetricKey: primaryMetric?.metricKey,
      guardrailsSummary,
      result: experiment.completionDecision as LearningResult,
      context,
      links: {
        reportUrl: experiment.reportUrl ?? undefined,
        ticketUrl: experiment.ticketUrl ?? undefined,
      },
      notes: experiment.notes ?? experiment.completionComment ?? undefined,
      ownerId: experiment.ownerId ?? undefined,
      updatedBy: userId ? new Types.ObjectId(userId) : undefined,
    };

    const existing = await this.learningModel
      .findOne({ experimentId: experiment._id })
      .exec();

    if (existing) {
      existing.experimentName = payload.experimentName;
      existing.hypothesis = payload.hypothesis ?? existing.hypothesis;
      existing.primaryMetricKey =
        payload.primaryMetricKey ?? existing.primaryMetricKey;
      existing.guardrailsSummary = payload.guardrailsSummary;
      existing.result = payload.result;
      existing.context = { ...existing.context, ...payload.context };
      existing.links = { ...existing.links, ...payload.links };
      existing.notes = payload.notes ?? existing.notes;
      existing.ownerId = payload.ownerId ?? existing.ownerId;
      existing.updatedBy = payload.updatedBy ?? existing.updatedBy;
      await existing.save();
      return existing;
    }

    return this.learningModel.create(payload);
  }

  async findOneByExperimentId(
    experimentId: string,
  ): Promise<ExperimentLearningDocument> {
    if (!Types.ObjectId.isValid(experimentId)) {
      throw new BadRequestException('Invalid experiment id');
    }
    const learning = await this.learningModel
      .findOne({ experimentId: new Types.ObjectId(experimentId) })
      .exec();
    if (!learning) {
      throw new NotFoundException(
        `Learning not found for experiment ${experimentId}`,
      );
    }
    return learning;
  }

  async update(
    experimentId: string,
    dto: UpdateLearningDto,
    userId?: string,
  ): Promise<ExperimentLearningDocument> {
    const learning = await this.findOneByExperimentId(experimentId);

    if (dto.hypothesis !== undefined) learning.hypothesis = dto.hypothesis;
    if (dto.primaryMetricKey !== undefined)
      learning.primaryMetricKey = dto.primaryMetricKey;
    if (dto.tags !== undefined) {
      learning.context = learning.context ?? {};
      learning.context.tags = dto.tags;
    }
    if (dto.targetingSummary !== undefined) {
      learning.context = learning.context ?? {};
      learning.context.targetingSummary = dto.targetingSummary;
    }
    if (dto.platforms !== undefined) {
      learning.context = learning.context ?? {};
      learning.context.platforms = dto.platforms;
    }
    if (dto.countries !== undefined) {
      learning.context = learning.context ?? {};
      learning.context.countries = dto.countries;
    }
    if (dto.reportUrl !== undefined) {
      learning.links = learning.links ?? {};
      learning.links.reportUrl = dto.reportUrl;
    }
    if (dto.ticketUrl !== undefined) {
      learning.links = learning.links ?? {};
      learning.links.ticketUrl = dto.ticketUrl;
    }
    if (dto.notes !== undefined) learning.notes = dto.notes;

    learning.updatedBy = userId ? new Types.ObjectId(userId) : undefined;
    await learning.save();

    await this.changelogModel.create({
      experimentId: learning.experimentId,
      userId: learning.updatedBy,
      action: 'learning_updated',
      metadata: { updatedFields: Object.keys(dto) },
    });

    return learning;
  }

  async findAll(
    query: QueryLearningsDto,
  ): Promise<ExperimentLearningDocument[]> {
    const filter: Record<string, unknown> = {};

    if (query.flagKey) {
      filter['context.flagKey'] = query.flagKey;
    }
    if (query.ownerId) {
      filter.ownerId = query.ownerId;
    }
    if (query.result) {
      filter.result = query.result;
    }
    if (query.primaryMetricKey) {
      filter.primaryMetricKey = query.primaryMetricKey;
    }
    if (query.from || query.to) {
      filter.updatedAt = {};
      if (query.from)
        (filter.updatedAt as Record<string, Date>).$gte = new Date(query.from);
      if (query.to)
        (filter.updatedAt as Record<string, Date>).$lte = new Date(query.to);
    }
    if (query.platforms) {
      filter['context.platforms'] = new RegExp(query.platforms, 'i');
    }
    if (query.countries) {
      filter['context.countries'] = new RegExp(query.countries, 'i');
    }

    if (query.search && query.search.trim()) {
      const searchStr = query.search.trim();
      const escaped = searchStr.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
      const re = new RegExp(escaped, 'i');
      const orConditions = [
        { experimentName: re },
        { hypothesis: re },
        { notes: re },
        { 'context.tags': re },
      ];
      const combined = { ...filter, $or: orConditions };
      return this.learningModel
        .find(combined)
        .sort({ updatedAt: -1 })
        .lean()
        .exec() as Promise<ExperimentLearningDocument[]>;
    }

    return this.learningModel
      .find(filter)
      .sort({ updatedAt: -1 })
      .lean()
      .exec() as Promise<ExperimentLearningDocument[]>;
  }

  async findSimilar(
    experimentId: string,
    limit: number = 5,
  ): Promise<
    Array<{
      experimentId: string;
      experimentName?: string;
      flagKey?: string;
      result: string;
      primaryMetricKey?: string;
      hadGuardrailTriggers: boolean;
      reportUrl?: string;
      score: number;
    }>
  > {
    const learning = await this.learningModel
      .findOne({ experimentId: new Types.ObjectId(experimentId) })
      .lean()
      .exec();
    if (!learning) return [];

    const others = await this.learningModel
      .find({ experimentId: { $ne: new Types.ObjectId(experimentId) } })
      .lean()
      .exec();

    const scored = await Promise.all(
      others.map(async (other) => {
        let score = 0;
        if (other.context?.flagKey === learning.context?.flagKey) score += 2;
        if (
          other.primaryMetricKey &&
          other.primaryMetricKey === learning.primaryMetricKey
        )
          score += 1;
        if (other.result === learning.result) score += 0.5;
        const myTags = new Set(learning.context?.tags ?? []);
        const commonTags = (other.context?.tags ?? []).filter((t) =>
          myTags.has(t),
        );
        score += commonTags.length;

        const triggerCount =
          await this.guardrailsService.getTriggerCountForExperiment(
            other.experimentId.toString(),
          );

        return {
          experimentId: other.experimentId.toString(),
          experimentName: other.experimentName,
          flagKey: other.context?.flagKey,
          result: other.result,
          primaryMetricKey: other.primaryMetricKey,
          hadGuardrailTriggers: triggerCount > 0,
          reportUrl: other.links?.reportUrl,
          score,
        };
      }),
    );

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  async ensureLearningFilledForComplete(
    experimentId: string,
    dto?: { hypothesis?: string; notes?: string },
    experiment?: { hypothesis?: string; notes?: string },
  ): Promise<void> {
    const fromDto =
      (dto?.hypothesis && dto.hypothesis.trim().length > 0) ||
      (dto?.notes && dto.notes.trim().length > 0);
    if (fromDto) return;

    const fromExperiment =
      (experiment?.hypothesis && experiment.hypothesis.trim().length > 0) ||
      (experiment?.notes && experiment.notes.trim().length > 0);
    if (fromExperiment) return;

    const learning = await this.learningModel
      .findOne({ experimentId: new Types.ObjectId(experimentId) })
      .exec();
    if (!learning) {
      throw new BadRequestException(
        'Заполните learning (гипотезу или заметки) перед завершением эксперимента',
      );
    }
    const hasContent =
      (learning.hypothesis && learning.hypothesis.trim().length > 0) ||
      (learning.notes && learning.notes.trim().length > 0);
    if (!hasContent) {
      throw new BadRequestException(
        'Заполните learning (гипотезу или заметки) перед завершением эксперимента',
      );
    }
  }
}
