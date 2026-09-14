import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Experiment,
  ExperimentDocument,
  ExperimentStatus,
} from './schemas/experiment.schema';
import {
  ExperimentVariant,
  ExperimentVariantDocument,
} from './schemas/experiment-variant.schema';
import {
  ExperimentMetric,
  ExperimentMetricDocument,
} from './schemas/experiment-metric.schema';
import {
  ExperimentReview,
  ExperimentReviewDocument,
} from './schemas/experiment-review.schema';
import {
  ExperimentChangelog,
  ExperimentChangelogDocument,
} from './schemas/experiment-changelog.schema';
import {
  ExperimentSnapshot,
  ExperimentSnapshotDocument,
} from './schemas/experiment-snapshot.schema';
import { CreateExperimentDto } from './dto/create-experiment.dto';
import { UpdateExperimentDto } from './dto/update-experiment.dto';
import { CompleteExperimentDto } from './dto/complete-experiment.dto';
import { UpdateTrafficDto } from './dto/update-traffic.dto';
import { FlagsService } from '../flags/flags.service';
import { MetricsService } from '../metrics/metrics.service';
import { MetricPresetsService } from '../metrics/metric-presets.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationTriggers } from '../notifications/notification-triggers';
import type { FeatureFlagDocument } from '../flags/schemas/feature-flag.schema';
import { Team, TeamDocument } from '../teams/schemas/team.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { TargetingDslService } from '../targeting-dsl/targeting-dsl.service';
import { LearningsService } from '../learnings/learnings.service';
import { SystemService } from '../system/system.service';

const DEFAULT_OWNER_ID = 'default-user';

interface ResolvedMetricItem {
  metricKey: string;
  isPrimary?: boolean;
  isGuardrail?: boolean;
  threshold?: number;
  action?: string;
  windowMinutes?: number;
}

@Injectable()
export class ExperimentsService {
  constructor(
    @InjectModel(Experiment.name)
    private readonly experimentModel: Model<ExperimentDocument>,
    @InjectModel(ExperimentVariant.name)
    private readonly variantModel: Model<ExperimentVariantDocument>,
    @InjectModel(ExperimentMetric.name)
    private readonly experimentMetricModel: Model<ExperimentMetricDocument>,
    @InjectModel(ExperimentReview.name)
    private readonly experimentReviewModel: Model<ExperimentReviewDocument>,
    @InjectModel(ExperimentChangelog.name)
    private readonly changelogModel: Model<ExperimentChangelogDocument>,
    @InjectModel(ExperimentSnapshot.name)
    private readonly snapshotModel: Model<ExperimentSnapshotDocument>,
    @InjectModel(Team.name)
    private readonly teamModel: Model<TeamDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly flagsService: FlagsService,
    private readonly metricsService: MetricsService,
    private readonly metricPresetsService: MetricPresetsService,
    private readonly notificationsService: NotificationsService,
    private readonly targetingDslService: TargetingDslService,
    private readonly learningsService: LearningsService,
    private readonly systemService: SystemService,
  ) {}

  async create(
    dto: CreateExperimentDto,
    ownerId: string = DEFAULT_OWNER_ID,
  ): Promise<ExperimentDocument> {
    const controlCount = dto.variants.filter((v) => v.isControl).length;
    if (controlCount !== 1) {
      throw new BadRequestException(
        'Exactly one variant must have isControl: true',
      );
    }

    const sumWeights = dto.variants.reduce((s, v) => s + v.weight, 0);
    if (sumWeights !== dto.trafficAllocation) {
      throw new BadRequestException(
        `Sum of variant weights (${sumWeights}) must equal trafficAllocation (${dto.trafficAllocation})`,
      );
    }

    if (dto.targetingExpression) {
      const validation = this.targetingDslService.validate(
        dto.targetingExpression,
      );
      if (!validation.isValid) {
        throw new BadRequestException(
          `Invalid targeting expression: ${validation.errors.map((e) => e.message).join('; ')}`,
        );
      }
    }

    const flag = await this.flagsService.findByKey(dto.flagKey);

    // Get experimenter's team
    const experimenter = await this.userModel.findById(ownerId);
    const teamId = experimenter?.teamId || null;

    const experiment = await this.experimentModel.create({
      name: dto.name,
      flagKey: dto.flagKey,
      description: dto.description,
      status: 'draft',
      currentVersion: 1,
      trafficAllocation: dto.trafficAllocation,
      targetingExpression: dto.targetingExpression ?? null,
      priority: 0,
      ownerId,
      teamId,
      hypothesis: dto.hypothesis ?? null,
      tags: dto.tags ?? [],
      targetingSummary: dto.targetingSummary ?? null,
      platforms: dto.platforms ?? null,
      countries: dto.countries ?? null,
      notes: dto.notes ?? null,
      reportUrl: dto.reportUrl ?? null,
      ticketUrl: dto.ticketUrl ?? null,
    });

    await this.variantModel.insertMany(
      dto.variants.map((v) => ({
        experimentId: experiment._id,
        name: v.name,
        value: v.value,
        weight: v.weight,
        isControl: v.isControl ?? false,
      })),
    );

    const metricsToCreate = await this.resolveExperimentMetrics(dto, flag);
    const experimentMetrics = metricsToCreate.map((m) => ({
      experimentId: experiment._id,
      metricKey: m.metricKey,
      isPrimary: m.isPrimary ?? false,
      isGuardrail: m.isGuardrail ?? false,
      threshold: m.threshold,
      action: m.action,
      windowMinutes: m.windowMinutes,
    }));
    await this.experimentMetricModel.insertMany(experimentMetrics);

    await this.saveSnapshot(experiment);

    // Log to changelog
    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: new Types.ObjectId(ownerId),
      action: 'created',
      metadata: {
        name: experiment.name,
        flagKey: experiment.flagKey,
        teamId: teamId?.toString(),
      },
    });

    // Send notification
    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_CREATED,
      severity: 'info',
      title: 'Experiment Created',
      message: `Experiment "${experiment.name}" has been created and is awaiting configuration.`,
      data: { experimentId: experiment._id.toString() },
      experimentId: experiment._id.toString(),
      ownerId,
    });

    return experiment;
  }

  private async resolveExperimentMetrics(
    createDto: CreateExperimentDto,
    flag: FeatureFlagDocument,
  ): Promise<ResolvedMetricItem[]> {
    const strategy =
      createDto.metricsMergeStrategy ?? this.detectStrategy(createDto);
    let baseMetrics: ResolvedMetricItem[] = [];
    const additionalMetrics: ResolvedMetricItem[] = (
      createDto.metrics ?? []
    ).map((m) => ({
      metricKey: m.metricKey,
      isPrimary: m.isPrimary,
      isGuardrail: m.isGuardrail,
      threshold: m.threshold,
      action: m.action,
      windowMinutes: m.windowMinutes,
    }));

    if (createDto.metricPresetId) {
      const preset = await this.metricPresetsService.findByKey(
        createDto.metricPresetId,
      );
      baseMetrics = [...preset.metrics];
    } else if (
      createDto.useRecommendedMetrics &&
      flag.recommendedMetrics?.length
    ) {
      baseMetrics = flag.recommendedMetrics.map((m) => ({
        metricKey: m.metricKey,
        isPrimary: m.isPrimary,
        isGuardrail: m.isGuardrail,
        threshold: m.threshold,
      }));
    }

    let finalMetrics: ResolvedMetricItem[];
    switch (strategy) {
      case 'replace':
        finalMetrics = additionalMetrics;
        break;
      case 'merge':
        finalMetrics = this.mergeMetrics(baseMetrics, additionalMetrics);
        break;
      case 'add':
        finalMetrics = this.addMetrics(baseMetrics, additionalMetrics);
        break;
      default:
        finalMetrics = this.mergeMetrics(baseMetrics, additionalMetrics);
    }

    if (finalMetrics.length === 0) {
      finalMetrics = this.getDefaultMetrics();
    }

    await this.validateMetricKeys(finalMetrics.map((m) => m.metricKey));

    const hasPrimary = finalMetrics.some((m) => m.isPrimary);
    if (!hasPrimary && finalMetrics.length > 0) {
      finalMetrics[0] = { ...finalMetrics[0], isPrimary: true };
    }

    return finalMetrics;
  }

  private detectStrategy(
    createDto: CreateExperimentDto,
  ): 'replace' | 'merge' | 'add' {
    const hasPreset = !!createDto.metricPresetId;
    const hasRecommended = !!createDto.useRecommendedMetrics;
    const hasCustom = !!(createDto.metrics && createDto.metrics.length > 0);

    if (hasCustom && !hasPreset && !hasRecommended) return 'replace';
    if (hasPreset || hasRecommended) return 'merge';
    return 'replace';
  }

  private mergeMetrics(
    baseMetrics: ResolvedMetricItem[],
    additionalMetrics: ResolvedMetricItem[],
  ): ResolvedMetricItem[] {
    const result = [...baseMetrics];
    for (const additional of additionalMetrics) {
      const existingIndex = result.findIndex(
        (m) => m.metricKey === additional.metricKey,
      );
      if (existingIndex !== -1) {
        result[existingIndex] = { ...result[existingIndex], ...additional };
      } else {
        result.push(additional);
      }
    }
    return result;
  }

  private addMetrics(
    baseMetrics: ResolvedMetricItem[],
    additionalMetrics: ResolvedMetricItem[],
  ): ResolvedMetricItem[] {
    const result = [...baseMetrics];
    const existingKeys = new Set(result.map((m) => m.metricKey));
    for (const additional of additionalMetrics) {
      if (!existingKeys.has(additional.metricKey)) {
        result.push(additional);
        existingKeys.add(additional.metricKey);
      }
    }
    return result;
  }

  private getDefaultMetrics(): ResolvedMetricItem[] {
    return [
      { metricKey: 'ctr', isPrimary: true },
      {
        metricKey: 'error_rate',
        isGuardrail: true,
        threshold: 5,
        action: 'pause',
        windowMinutes: 10,
      },
    ];
  }

  private async validateMetricKeys(metricKeys: string[]): Promise<void> {
    for (const key of metricKeys) {
      await this.metricsService.findByKey(key);
    }
  }

  async findById(id: string): Promise<ExperimentDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid experiment id');
    }
    const experiment = await this.experimentModel.findById(id).exec();
    if (!experiment) {
      throw new NotFoundException(`Experiment with id "${id}" not found`);
    }
    return experiment;
  }

  async getActiveExperiments(flagKey: string): Promise<ExperimentDocument[]> {
    return this.experimentModel
      .find({ flagKey, status: { $in: ['running', 'paused'] } })
      .sort({ priority: -1 })
      .exec();
  }

  async getVariants(
    experimentId: string,
  ): Promise<ExperimentVariantDocument[]> {
    if (!Types.ObjectId.isValid(experimentId)) {
      throw new BadRequestException('Invalid experiment id');
    }
    await this.findById(experimentId);
    return this.variantModel
      .find({ experimentId: new Types.ObjectId(experimentId) })
      .sort({ name: 1 })
      .exec();
  }

  async start(id: string, userId: string): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    await this.assertCanStartExperiment(experiment, userId);

    if (experiment.status !== 'approved') {
      throw new BadRequestException(
        `Experiment can only be started from status "approved", current: "${experiment.status}"`,
      );
    }

    try {
      experiment.status = 'running' as ExperimentStatus;
      experiment.startedAt = new Date();
      await experiment.save();
    } catch (err: unknown) {
      const mongoErr = err as { code?: number };
      if (mongoErr.code === 11000) {
        throw new ConflictException(
          `Another experiment for flag "${experiment.flagKey}" is already running or paused`,
        );
      }
      throw err;
    }

    // Send notification
    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_STARTED,
      severity: 'info',
      title: 'Experiment Started',
      message: `Experiment "${experiment.name}" has been started with ${experiment.trafficAllocation}% traffic allocation.`,
      data: {
        experimentId: experiment._id.toString(),
        flagKey: experiment.flagKey,
        trafficAllocation: experiment.trafficAllocation,
      },
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  async pause(id: string, reason?: string): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'running') {
      throw new BadRequestException(
        `Only running experiments can be paused, current: "${experiment.status}"`,
      );
    }

    experiment.status = 'paused' as ExperimentStatus;
    await experiment.save();

    // Log to changelog
    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: experiment.ownerId
        ? new Types.ObjectId(experiment.ownerId)
        : undefined,
      action: 'paused',
      comment: reason,
      metadata: {
        reason,
        pausedAt: new Date(),
      },
    });

    // Send notification
    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_PAUSED,
      severity: 'warning',
      title: 'Experiment Paused',
      message: `Experiment "${experiment.name}" has been paused${reason ? `. Reason: ${reason}` : ''}.`,
      data: { experimentId: experiment._id.toString(), reason },
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  async increaseTraffic(
    id: string,
    dto: UpdateTrafficDto,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'draft' && experiment.status !== 'approved') {
      throw new BadRequestException(
        `Traffic can only be changed for draft or approved experiments (freeze-after-start). Current: "${experiment.status}"`,
      );
    }

    experiment.trafficAllocation = dto.trafficAllocation;
    await experiment.save();
    return experiment;
  }

  async requestReview(id: string): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'draft') {
      throw new BadRequestException(
        'Only draft experiments can be sent for review',
      );
    }

    experiment.status = 'review' as ExperimentStatus;
    await experiment.save();

    // Send notification
    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_REVIEW_REQUESTED,
      severity: 'info',
      title: 'New Review Request',
      message: `Experiment "${experiment.name}" has been sent for review.`,
      data: { experimentId: experiment._id.toString() },
      experimentId: experiment._id.toString(),
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  /**
   * Ensures the user can start the experiment (after approval).
   * With team: user must be in team.approverIds or be admin.
   * Without team: only admin can start.
   */
  private async assertCanStartExperiment(
    experiment: ExperimentDocument,
    userId: string,
  ): Promise<void> {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (experiment.teamId) {
      const team = await this.teamModel.findById(experiment.teamId);
      if (!team) {
        throw new NotFoundException('Team not found');
      }
      const isInApproverList = team.approverIds.some(
        (id) => id.toString() === userId,
      );
      if (!isInApproverList && user.role !== 'admin') {
        throw new BadRequestException(
          "Only admin or an approver of this experiment's team can start the experiment",
        );
      }
    } else {
      if (user.role !== 'admin') {
        throw new BadRequestException(
          'Only admin can start experiments without team',
        );
      }
    }
  }

  /**
   * Ensures the user can perform a review action (approve, reject, request rework).
   * With team: user must be in team.approverIds or be admin.
   * Without team: only admin can perform the action.
   */
  private async assertReviewPermission(
    experiment: ExperimentDocument,
    approverId: string,
    approverRole: string,
    action: string,
  ): Promise<void> {
    if (experiment.teamId) {
      const team = await this.teamModel.findById(experiment.teamId);
      if (!team) {
        throw new NotFoundException('Team not found');
      }
      const isInApproverList = team.approverIds.some(
        (id) => id.toString() === approverId,
      );
      if (!isInApproverList && approverRole !== 'admin') {
        throw new BadRequestException(
          'You are not in the approver list for this team',
        );
      }
    } else {
      if (approverRole !== 'admin') {
        throw new BadRequestException(
          `Only admin can ${action} experiments without team`,
        );
      }
    }
  }

  async approve(
    id: string,
    approverId: string,
    comment?: string,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'review') {
      throw new BadRequestException(
        'Only experiments in review can be approved',
      );
    }

    const approver = await this.userModel.findById(approverId);
    if (!approver) {
      throw new NotFoundException('Approver not found');
    }

    await this.assertReviewPermission(
      experiment,
      approverId,
      approver.role,
      'approve',
    );

    // Create approval record (will throw if already exists due to unique constraint)
    try {
      await this.experimentReviewModel.create({
        experimentId: experiment._id,
        reviewerId: new Types.ObjectId(approverId),
        action: 'approved',
        comment,
      });
    } catch (err: any) {
      if (err.code === 11000) {
        throw new ConflictException(
          'You have already reviewed this experiment',
        );
      }
      throw err;
    }

    // Count unique approvals
    const approvalCount = await this.experimentReviewModel.countDocuments({
      experimentId: experiment._id,
      action: 'approved',
    });

    // Get required threshold
    let minApprovals = 1;
    if (experiment.teamId) {
      const team = await this.teamModel.findById(experiment.teamId);
      minApprovals = team?.minApprovals || 1;
    }

    const thresholdReached = approvalCount >= minApprovals;

    // Log to changelog
    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: new Types.ObjectId(approverId),
      action: 'approved',
      comment,
      metadata: {
        approvalCount,
        minApprovals,
        thresholdReached,
      },
    });

    // If threshold reached → change status
    if (thresholdReached) {
      experiment.status = 'approved' as ExperimentStatus;
      await experiment.save();

      // Log status change
      await this.changelogModel.create({
        experimentId: experiment._id,
        userId: new Types.ObjectId(approverId),
        action: 'status_changed',
        metadata: {
          from: 'review',
          to: 'approved',
          reason: 'approval_threshold_reached',
        },
      });

      // Send notification
      await this.notificationsService.send({
        type: NotificationTriggers.EXPERIMENT_APPROVED,
        severity: 'info',
        title: 'Experiment Approved',
        message: `Experiment "${experiment.name}" has been approved and is ready to start.`,
        data: { experimentId: experiment._id.toString() },
        experimentId: experiment._id.toString(),
        ownerId: experiment.ownerId?.toString(),
      });
    } else {
      // Partial approval notification to owner
      await this.notificationsService.send({
        type: 'experiment.partial_approval',
        severity: 'info',
        title: 'Partial Approval',
        message: `Experiment "${experiment.name}" received approval ${approvalCount}/${minApprovals}. Waiting for more approvals.`,
        data: {
          experimentId: experiment._id.toString(),
          approvalCount,
          minApprovals,
        },
        ownerId: experiment.ownerId?.toString(),
      });
    }

    return experiment;
  }

  async reject(
    id: string,
    approverId: string,
    comment: string,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'review') {
      throw new BadRequestException(
        'Only experiments in review can be rejected',
      );
    }

    const approver = await this.userModel.findById(approverId);
    if (!approver) {
      throw new NotFoundException('Approver not found');
    }
    await this.assertReviewPermission(
      experiment,
      approverId,
      approver.role,
      'reject',
    );

    await this.experimentReviewModel.create({
      experimentId: experiment._id,
      reviewerId: new Types.ObjectId(approverId),
      action: 'rejected',
      comment,
    });

    experiment.status = 'rejected' as ExperimentStatus;
    await experiment.save();

    // Log to changelog
    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: new Types.ObjectId(approverId),
      action: 'rejected',
      comment,
      metadata: {
        from: 'review',
        to: 'rejected',
      },
    });

    // Send notification
    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_REJECTED,
      severity: 'warning',
      title: 'Experiment Rejected',
      message: `Experiment "${experiment.name}" has been rejected. Reason: ${comment}`,
      data: { experimentId: experiment._id.toString() },
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  async complete(
    id: string,
    dto: CompleteExperimentDto,
    userId?: string,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (!['running', 'paused'].includes(experiment.status)) {
      throw new BadRequestException(
        'Only running/paused experiments can be completed',
      );
    }

    const learningPolicy = await this.systemService.getLearningPolicy();
    if (learningPolicy.requireLearningBeforeComplete) {
      await this.learningsService.ensureLearningFilledForComplete(
        id,
        undefined,
        experiment,
      );
    }

    if (dto.decision === 'rollout_winner') {
      if (!dto.winnerVariantId) {
        throw new BadRequestException(
          'winnerVariantId is required when decision is rollout_winner',
        );
      }
      const variants = await this.getVariants(id);
      const winnerExists = variants.some(
        (v) => v._id.toString() === dto.winnerVariantId,
      );
      if (!winnerExists) {
        throw new BadRequestException(
          `Variant "${dto.winnerVariantId}" does not belong to this experiment`,
        );
      }
      experiment.winnerVariantId = new Types.ObjectId(dto.winnerVariantId);
    }

    experiment.status = 'completed' as ExperimentStatus;
    experiment.completedAt = new Date();
    experiment.completionDecision = dto.decision;
    experiment.completionComment = dto.comment;
    await experiment.save();

    await this.changelogModel.create({
      experimentId: experiment._id,
      action: 'completed',
      comment: dto.comment,
      metadata: {
        decision: dto.decision,
        winnerVariantId: dto.winnerVariantId ?? null,
      },
    });

    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_COMPLETED,
      severity: 'info',
      title: 'Experiment Completed',
      message: `Experiment "${experiment.name}" completed with decision: ${dto.decision}. ${dto.comment}`,
      data: {
        experimentId: experiment._id.toString(),
        decision: dto.decision,
        winnerVariantId: dto.winnerVariantId,
      },
      ownerId: experiment.ownerId?.toString(),
    });

    const variants = await this.getVariants(id);
    const metrics = await this.experimentMetricModel
      .find({ experimentId: experiment._id })
      .exec();
    await this.learningsService.createOrUpdateFromComplete(
      experiment,
      variants,
      metrics,
      dto,
      userId,
    );

    return experiment;
  }

  async getChangelog(
    experimentId: string,
  ): Promise<ExperimentChangelogDocument[]> {
    if (!Types.ObjectId.isValid(experimentId)) {
      throw new BadRequestException('Invalid experiment id');
    }

    await this.findById(experimentId);

    return this.changelogModel
      .find({ experimentId: new Types.ObjectId(experimentId) })
      .sort({ createdAt: -1 })
      .populate('userId', 'email role')
      .exec();
  }

  async getReviews(experimentId: string): Promise<ExperimentReviewDocument[]> {
    if (!Types.ObjectId.isValid(experimentId)) {
      throw new BadRequestException('Invalid experiment id');
    }

    await this.findById(experimentId);

    return this.experimentReviewModel
      .find({ experimentId: new Types.ObjectId(experimentId) })
      .sort({ createdAt: -1 })
      .populate('reviewerId', 'email role')
      .exec();
  }

  // --- Lifecycle: resume (paused -> running) ---

  async resume(id: string): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'paused') {
      throw new BadRequestException(
        `Only paused experiments can be resumed, current: "${experiment.status}"`,
      );
    }

    try {
      experiment.status = 'running' as ExperimentStatus;
      await experiment.save();
    } catch (err: unknown) {
      const mongoErr = err as { code?: number };
      if (mongoErr.code === 11000) {
        throw new ConflictException(
          `Another experiment for flag "${experiment.flagKey}" is already running`,
        );
      }
      throw err;
    }

    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: experiment.ownerId
        ? new Types.ObjectId(experiment.ownerId)
        : undefined,
      action: 'resumed',
      metadata: { resumedAt: new Date() },
    });

    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_RESUMED,
      severity: 'info',
      title: 'Experiment Resumed',
      message: `Experiment "${experiment.name}" has been resumed.`,
      data: { experimentId: experiment._id.toString() },
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  // --- Lifecycle: archive (completed -> archived) ---

  async archive(id: string): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'completed') {
      throw new BadRequestException(
        `Only completed experiments can be archived, current: "${experiment.status}"`,
      );
    }

    experiment.status = 'archived' as ExperimentStatus;
    await experiment.save();

    await this.changelogModel.create({
      experimentId: experiment._id,
      action: 'archived',
      metadata: { archivedAt: new Date() },
    });

    await this.notificationsService.send({
      type: NotificationTriggers.EXPERIMENT_ARCHIVED,
      severity: 'info',
      title: 'Experiment Archived',
      message: `Experiment "${experiment.name}" has been archived.`,
      data: { experimentId: experiment._id.toString() },
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  // --- Lifecycle: revise (rejected -> draft) ---

  async revise(id: string): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'rejected') {
      throw new BadRequestException(
        `Only rejected experiments can be revised, current: "${experiment.status}"`,
      );
    }

    experiment.status = 'draft' as ExperimentStatus;
    experiment.currentVersion += 1;
    await experiment.save();

    await this.experimentReviewModel.deleteMany({
      experimentId: experiment._id,
    });

    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: experiment.ownerId
        ? new Types.ObjectId(experiment.ownerId)
        : undefined,
      action: 'revised',
      metadata: {
        from: 'rejected',
        to: 'draft',
        newVersion: experiment.currentVersion,
      },
    });

    return experiment;
  }

  // --- Review: request rework (review -> draft) ---

  async requestRework(
    id: string,
    approverId: string,
    comment: string,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'review') {
      throw new BadRequestException(
        'Only experiments in review can be sent back for rework',
      );
    }

    const approver = await this.userModel.findById(approverId);
    if (!approver) {
      throw new NotFoundException('Approver not found');
    }
    await this.assertReviewPermission(
      experiment,
      approverId,
      approver.role,
      'request rework',
    );

    await this.experimentReviewModel.create({
      experimentId: experiment._id,
      reviewerId: new Types.ObjectId(approverId),
      action: 'request_rework',
      comment,
    });

    experiment.status = 'draft' as ExperimentStatus;
    await experiment.save();

    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: new Types.ObjectId(approverId),
      action: 'request_rework',
      comment,
      metadata: { from: 'review', to: 'draft' },
    });

    await this.notificationsService.send({
      type: 'experiment.rework_requested',
      severity: 'warning',
      title: 'Rework Requested',
      message: `Experiment "${experiment.name}" was sent back for rework. Reason: ${comment}`,
      data: { experimentId: experiment._id.toString() },
      ownerId: experiment.ownerId?.toString(),
    });

    return experiment;
  }

  // --- Update experiment (draft only, freeze-after-start) ---

  async update(
    id: string,
    dto: UpdateExperimentDto,
    userId?: string,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'draft') {
      throw new BadRequestException(
        `Experiment can only be edited in "draft" status (freeze-after-start). Current: "${experiment.status}"`,
      );
    }

    if (dto.name !== undefined) experiment.name = dto.name;
    if (dto.description !== undefined) experiment.description = dto.description;
    if (dto.hypothesis !== undefined) experiment.hypothesis = dto.hypothesis;
    if (dto.tags !== undefined) experiment.tags = dto.tags;
    if (dto.targetingSummary !== undefined)
      experiment.targetingSummary = dto.targetingSummary;
    if (dto.platforms !== undefined) experiment.platforms = dto.platforms;
    if (dto.countries !== undefined) experiment.countries = dto.countries;
    if (dto.notes !== undefined) experiment.notes = dto.notes;
    if (dto.reportUrl !== undefined) experiment.reportUrl = dto.reportUrl;
    if (dto.ticketUrl !== undefined) experiment.ticketUrl = dto.ticketUrl;
    if (dto.targetingExpression !== undefined) {
      if (dto.targetingExpression) {
        const validation = this.targetingDslService.validate(
          dto.targetingExpression,
        );
        if (!validation.isValid) {
          throw new BadRequestException(
            `Invalid targeting expression: ${validation.errors.map((e) => e.message).join('; ')}`,
          );
        }
      }
      experiment.targetingExpression = dto.targetingExpression;
    }

    if (dto.variants) {
      const controlCount = dto.variants.filter((v) => v.isControl).length;
      if (controlCount !== 1) {
        throw new BadRequestException(
          'Exactly one variant must have isControl: true',
        );
      }

      const trafficAllocation =
        dto.trafficAllocation ?? experiment.trafficAllocation;
      const sumWeights = dto.variants.reduce((s, v) => s + v.weight, 0);
      if (sumWeights !== trafficAllocation) {
        throw new BadRequestException(
          `Sum of variant weights (${sumWeights}) must equal trafficAllocation (${trafficAllocation})`,
        );
      }

      await this.variantModel.deleteMany({ experimentId: experiment._id });
      await this.variantModel.insertMany(
        dto.variants.map((v) => ({
          experimentId: experiment._id,
          name: v.name,
          value: v.value,
          weight: v.weight,
          isControl: v.isControl ?? false,
        })),
      );
    }

    if (dto.trafficAllocation !== undefined) {
      experiment.trafficAllocation = dto.trafficAllocation;
    }

    if (dto.metrics) {
      await this.validateMetricKeys(dto.metrics.map((m) => m.metricKey));
      await this.experimentMetricModel.deleteMany({
        experimentId: experiment._id,
      });
      await this.experimentMetricModel.insertMany(
        dto.metrics.map((m) => ({
          experimentId: experiment._id,
          metricKey: m.metricKey,
          isPrimary: m.isPrimary ?? false,
          isGuardrail: m.isGuardrail ?? false,
          threshold: m.threshold,
          action: m.action,
          windowMinutes: m.windowMinutes,
        })),
      );
    }

    experiment.currentVersion += 1;
    await experiment.save();

    await this.saveSnapshot(experiment);

    await this.changelogModel.create({
      experimentId: experiment._id,
      userId: userId ? new Types.ObjectId(userId) : undefined,
      action: 'updated',
      metadata: {
        version: experiment.currentVersion,
        changedFields: Object.keys(dto).filter(
          (k) => (dto as Record<string, unknown>)[k] !== undefined,
        ),
      },
    });

    return experiment;
  }

  // --- Guardrail rollback to control ---

  async rollbackToControl(
    id: string,
    reason?: string,
  ): Promise<ExperimentDocument> {
    const experiment = await this.findById(id);

    if (experiment.status !== 'running') {
      throw new BadRequestException(
        `Only running experiments can be rolled back, current: "${experiment.status}"`,
      );
    }

    experiment.rolledBack = true;
    await experiment.save();

    await this.changelogModel.create({
      experimentId: experiment._id,
      action: 'rolled_back_to_control',
      comment: reason,
      metadata: {
        reason,
        rolledBackAt: new Date(),
      },
    });

    return experiment;
  }

  // --- Versioning: save snapshot ---

  private async saveSnapshot(experiment: ExperimentDocument): Promise<void> {
    const variants = await this.variantModel
      .find({ experimentId: experiment._id })
      .lean()
      .exec();
    const metrics = await this.experimentMetricModel
      .find({ experimentId: experiment._id })
      .lean()
      .exec();

    await this.snapshotModel.create({
      experimentId: experiment._id,
      version: experiment.currentVersion,
      snapshot: {
        name: experiment.name,
        flagKey: experiment.flagKey,
        description: experiment.description,
        trafficAllocation: experiment.trafficAllocation,
        targetingExpression: experiment.targetingExpression,
        variants: variants.map((v) => ({
          name: v.name,
          value: v.value,
          weight: v.weight,
          isControl: v.isControl,
        })),
        metrics: metrics.map((m) => ({
          metricKey: m.metricKey,
          isPrimary: m.isPrimary,
          isGuardrail: m.isGuardrail,
          threshold: m.threshold,
          action: m.action,
          windowMinutes: m.windowMinutes,
        })),
      },
    });
  }

  // --- Versioning: list snapshots ---

  async getVersions(
    experimentId: string,
  ): Promise<ExperimentSnapshotDocument[]> {
    if (!Types.ObjectId.isValid(experimentId)) {
      throw new BadRequestException('Invalid experiment id');
    }
    await this.findById(experimentId);

    return this.snapshotModel
      .find({ experimentId: new Types.ObjectId(experimentId) })
      .sort({ version: -1 })
      .exec();
  }

  // --- Versioning: get specific snapshot ---

  async getVersion(
    experimentId: string,
    version: number,
  ): Promise<ExperimentSnapshotDocument> {
    if (!Types.ObjectId.isValid(experimentId)) {
      throw new BadRequestException('Invalid experiment id');
    }
    await this.findById(experimentId);

    const snapshot = await this.snapshotModel
      .findOne({
        experimentId: new Types.ObjectId(experimentId),
        version,
      })
      .exec();

    if (!snapshot) {
      throw new NotFoundException(
        `Version ${version} not found for experiment "${experimentId}"`,
      );
    }

    return snapshot;
  }
}
