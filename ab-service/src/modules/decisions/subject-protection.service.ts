import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  SubjectCooldown,
  SubjectCooldownDocument,
} from './schemas/subject-cooldown.schema';
import { Decision, DecisionDocument } from './schemas/decision.schema';
import { ExperimentDocument } from '../experiments/schemas/experiment.schema';
import { UserProtectionConfig } from '../system/schemas/system-settings.schema';
import { createHash } from 'crypto';

@Injectable()
export class SubjectProtectionService {
  constructor(
    @InjectModel(SubjectCooldown.name)
    private readonly cooldownModel: Model<SubjectCooldownDocument>,
    @InjectModel(Decision.name)
    private readonly decisionModel: Model<DecisionDocument>,
  ) {}

  /**
   * Check if subject is currently on cooldown
   */
  async isOnCooldown(subjectId: string): Promise<boolean> {
    const record = await this.cooldownModel.findOne({ subjectId }).exec();

    if (!record || !record.cooldownUntil) {
      return false;
    }

    const now = new Date();
    if (record.cooldownUntil > now) {
      return true;
    }

    // Cooldown expired, clear it
    await this.cooldownModel.updateOne(
      { subjectId },
      { $set: { cooldownUntil: null } },
    );

    return false;
  }

  /**
   * Count active experiment enrollments for subject
   * Active = experiments with status 'running' or 'paused'
   */
  async countActiveEnrollments(subjectId: string): Promise<number> {
    const decisions = await this.decisionModel
      .find({
        subjectId,
        source: 'experiment',
        experimentId: { $ne: null },
      })
      .populate({
        path: 'experimentId',
        match: { status: { $in: ['running', 'paused'] } },
      })
      .exec();

    // Filter out decisions where experiment doesn't match (completed/archived)
    const activeDecisions = decisions.filter((d) => d.experimentId != null);

    return activeDecisions.length;
  }

  /**
   * Get available enrollment slots
   */
  async getAvailableSlots(
    subjectId: string,
    maxConcurrent: number,
  ): Promise<number> {
    const currentEnrollments = await this.countActiveEnrollments(subjectId);
    return Math.max(0, maxConcurrent - currentEnrollments);
  }

  /**
   * Select top experiments by priority, with hash-based tiebreaker
   */
  selectTopExperiments(
    applicable: ExperimentDocument[],
    limit: number,
    subjectId: string,
  ): ExperimentDocument[] {
    if (applicable.length === 0) return [];

    // Sort by priority descending, then by stable hash (subjectId + experimentId)
    const sorted = [...applicable].sort((a, b) => {
      // Primary sort: priority descending
      if (a.priority !== b.priority) {
        return b.priority - a.priority;
      }

      // Secondary sort: hash-based tiebreaker for stability
      const hashA = this.hashExperimentForSubject(subjectId, a._id.toString());
      const hashB = this.hashExperimentForSubject(subjectId, b._id.toString());

      return hashA - hashB;
    });

    return sorted.slice(0, limit);
  }

  /**
   * Check if subject is already enrolled in experiment
   */
  async isAlreadyEnrolled(
    subjectId: string,
    experimentId: string | Types.ObjectId,
  ): Promise<boolean> {
    const expId =
      typeof experimentId === 'string'
        ? new Types.ObjectId(experimentId)
        : experimentId;

    const decision = await this.decisionModel
      .findOne({
        subjectId,
        experimentId: expId,
      })
      .exec();

    return decision != null;
  }

  /**
   * Record new enrollment and update cooldown tracking
   */
  async recordEnrollment(
    subjectId: string,
    experimentId: string | Types.ObjectId,
    config: UserProtectionConfig,
  ): Promise<void> {
    const now = new Date();

    let record = await this.cooldownModel.findOne({ subjectId }).exec();

    if (!record) {
      // Create new record
      record = await this.cooldownModel.create({
        subjectId,
        enrollmentCount: 0,
        windowStartedAt: now,
        cooldownUntil: null,
        lastEnrollmentAt: null,
      });
    }

    // Check if window expired
    const windowMs = config.cooldownWindowDays * 24 * 60 * 60 * 1000;
    const windowExpired =
      now.getTime() - record.windowStartedAt.getTime() > windowMs;

    if (windowExpired) {
      // Reset window
      record.enrollmentCount = 0;
      record.windowStartedAt = now;
    }

    // Increment enrollment count
    record.enrollmentCount += 1;
    record.lastEnrollmentAt = now;

    // Check if cooldown should be triggered
    if (record.enrollmentCount >= config.cooldownTrigger) {
      const cooldownMs = config.cooldownDurationDays * 24 * 60 * 60 * 1000;
      record.cooldownUntil = new Date(now.getTime() + cooldownMs);
      record.enrollmentCount = 0; // Reset counter
      record.windowStartedAt = now; // Reset window
    }

    await record.save();
  }

  /**
   * Hash experiment ID with subject ID for stable tiebreaking
   */
  private hashExperimentForSubject(
    subjectId: string,
    experimentId: string,
  ): number {
    const hash = createHash('md5')
      .update(`${subjectId}:${experimentId}`)
      .digest('hex');

    // Convert first 8 hex chars to integer
    return parseInt(hash.substring(0, 8), 16);
  }
}
