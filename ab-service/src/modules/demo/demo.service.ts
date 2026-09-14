import { Injectable, ConflictException, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthService } from '../auth/auth.service';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { User, UserDocument } from '../users/schemas/user.schema';
import { Team, TeamDocument } from '../teams/schemas/team.schema';
import {
  FeatureFlag,
  FeatureFlagDocument,
} from '../flags/schemas/feature-flag.schema';
import {
  Experiment,
  ExperimentDocument,
} from '../experiments/schemas/experiment.schema';
import {
  ExperimentVariant,
  ExperimentVariantDocument,
} from '../experiments/schemas/experiment-variant.schema';
import {
  ExperimentMetric,
  ExperimentMetricDocument,
} from '../experiments/schemas/experiment-metric.schema';
import {
  Decision,
  DecisionDocument,
} from '../decisions/schemas/decision.schema';

const DEMO_PASSWORD = 'demo123456';
const DEMO_TEAM_NAME = 'Product Team Alpha';
const DEMO_FLAG_KEY = 'demo_button_color';
const DEMO_FLAG_KEY_2 = 'demo_algo_rank';
const DEMO_FLAG_KEY_3 = 'demo_search_ui';
const DEMO_FLAG_KEY_4 = 'demo_landing_hero';
const DEMO_FLAG_KEY_5 = 'demo_recommendations';
const DECISION_ID_PREFIX = 'demo-';

export interface SeedResult {
  message: string;
  users: number;
  team: boolean;
  flags: number;
  experiments: number;
  decisions: number;
  events: number;
}

@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(
    private readonly authService: AuthService,
    private readonly clickhouse: ClickHouseService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Team.name) private readonly teamModel: Model<TeamDocument>,
    @InjectModel(FeatureFlag.name)
    private readonly flagModel: Model<FeatureFlagDocument>,
    @InjectModel(Experiment.name)
    private readonly experimentModel: Model<ExperimentDocument>,
    @InjectModel(ExperimentVariant.name)
    private readonly variantModel: Model<ExperimentVariantDocument>,
    @InjectModel(ExperimentMetric.name)
    private readonly metricModel: Model<ExperimentMetricDocument>,
    @InjectModel(Decision.name)
    private readonly decisionModel: Model<DecisionDocument>,
  ) {}

  async seed(): Promise<SeedResult> {
    const existing = await this.flagModel.findOne({ key: DEMO_FLAG_KEY });
    if (existing) {
      throw new ConflictException(
        'Demo data already seeded. Use POST /api/demo/clear first.',
      );
    }

    const now = new Date();
    const daysAgo = (d: number) =>
      new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

    // ── Users ─────────────────────────────────────────────────────────────────
    let usersCount = 0;

    const expUser = await this.authService.createUserByAdmin({
      email: 'experimenter@demo.com',
      password: DEMO_PASSWORD,
      name: 'Demo Experimenter',
      role: 'experimenter',
    });
    usersCount++;

    const aprUser = await this.authService.createUserByAdmin({
      email: 'approver@demo.com',
      password: DEMO_PASSWORD,
      name: 'Demo Approver',
      role: 'approver',
    });
    usersCount++;

    await this.authService.createUserByAdmin({
      email: 'viewer@demo.com',
      password: DEMO_PASSWORD,
      name: 'Demo Viewer',
      role: 'viewer',
    });
    usersCount++;

    const admin = await this.userModel.findOne({ role: 'admin' });
    if (!admin) {
      throw new ConflictException(
        'No admin user found. Create an admin first (e.g. via env on first start).',
      );
    }

    // ── Team ──────────────────────────────────────────────────────────────────
    const team = await this.teamModel.create({
      name: DEMO_TEAM_NAME,
      description: 'Demo team for A/B experiments',
      approverIds: [new Types.ObjectId(aprUser.id)],
      minApprovals: 1,
      memberIds: [new Types.ObjectId(expUser.id)],
      ownerId: admin._id,
      status: 'active',
    });

    await this.userModel.updateOne(
      { _id: expUser.id },
      { $set: { teamId: team._id } },
    );

    // ── Feature flags ─────────────────────────────────────────────────────────
    await this.flagModel.insertMany([
      {
        key: DEMO_FLAG_KEY,
        type: 'string',
        defaultValue: 'green',
        status: 'active',
        description: 'Demo button color flag',
      },
      {
        key: DEMO_FLAG_KEY_2,
        type: 'string',
        defaultValue: 'v1',
        status: 'active',
        description: 'Demo ranking algorithm flag',
      },
      {
        key: DEMO_FLAG_KEY_3,
        type: 'string',
        defaultValue: 'compact',
        status: 'active',
        description: 'Demo search results layout',
      },
      {
        key: DEMO_FLAG_KEY_4,
        type: 'string',
        defaultValue: 'old',
        status: 'active',
        description: 'Demo landing hero variant',
      },
      {
        key: DEMO_FLAG_KEY_5,
        type: 'string',
        defaultValue: 'popular',
        status: 'active',
        description: 'Demo recommendations algorithm',
      },
    ]);

    // ── Experiment 1: Button Color Test ───────────────────────────────────────
    // 21 days, strong CTR uplift (60% → 75%), large volume
    const exp1 = await this.experimentModel.create({
      name: 'Demo: Button Color Test',
      flagKey: DEMO_FLAG_KEY,
      description:
        'Tests whether a blue CTA button drives more clicks than green',
      hypothesis: 'Blue button increases CTR by at least 10% vs green',
      status: 'running',
      trafficAllocation: 80,
      priority: 5,
      startedAt: daysAgo(21),
      currentVersion: 1,
      rolledBack: false,
      ownerId: expUser.id,
      teamId: team._id,
    });

    const [ctrl1, trt1] = await this.variantModel.insertMany([
      {
        experimentId: exp1._id,
        name: 'Control (Green)',
        value: 'green',
        weight: 40,
        isControl: true,
      },
      {
        experimentId: exp1._id,
        name: 'Treatment (Blue)',
        value: 'blue',
        weight: 40,
        isControl: false,
      },
    ]);

    await this.metricModel.insertMany([
      {
        experimentId: exp1._id,
        metricKey: 'impressions',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp1._id,
        metricKey: 'ctr',
        isPrimary: true,
        isGuardrail: false,
      },
      {
        experimentId: exp1._id,
        metricKey: 'conversion',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp1._id,
        metricKey: 'error_rate',
        isPrimary: false,
        isGuardrail: true,
        threshold: 5,
        action: 'pause',
        windowMinutes: 10,
      },
    ]);

    // ── Experiment 2: Checkout Flow Test ──────────────────────────────────────
    // 14 days, conversion + revenue uplift
    const exp2 = await this.experimentModel.create({
      name: 'Demo: Checkout Flow Test',
      flagKey: DEMO_FLAG_KEY_2,
      description: 'Tests new one-page checkout vs multi-step flow',
      hypothesis:
        'One-page checkout reduces drop-off and increases revenue per user',
      status: 'running',
      trafficAllocation: 70,
      priority: 4,
      startedAt: daysAgo(14),
      currentVersion: 1,
      rolledBack: false,
      ownerId: expUser.id,
      teamId: team._id,
    });

    const [ctrl2, trt2] = await this.variantModel.insertMany([
      {
        experimentId: exp2._id,
        name: 'Control (Multi-step)',
        value: 'v1',
        weight: 35,
        isControl: true,
      },
      {
        experimentId: exp2._id,
        name: 'Treatment (One-page)',
        value: 'v2',
        weight: 35,
        isControl: false,
      },
    ]);

    await this.metricModel.insertMany([
      {
        experimentId: exp2._id,
        metricKey: 'ctr',
        isPrimary: true,
        isGuardrail: false,
      },
      {
        experimentId: exp2._id,
        metricKey: 'conversion',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp2._id,
        metricKey: 'revenue_per_user',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp2._id,
        metricKey: 'error_rate',
        isPrimary: false,
        isGuardrail: true,
        threshold: 5,
        action: 'pause',
        windowMinutes: 10,
      },
    ]);

    // ── Experiment 3: Search UI ───────────────────────────────────────────────
    const exp3 = await this.experimentModel.create({
      name: 'Demo: Search Results Layout',
      flagKey: DEMO_FLAG_KEY_3,
      description: 'Compact vs expanded search result cards',
      hypothesis: 'Compact layout increases result clicks and time on page',
      status: 'running',
      trafficAllocation: 75,
      priority: 3,
      startedAt: daysAgo(12),
      currentVersion: 1,
      rolledBack: false,
      ownerId: expUser.id,
      teamId: team._id,
    });
    const [ctrl3, trt3] = await this.variantModel.insertMany([
      {
        experimentId: exp3._id,
        name: 'Control (Expanded)',
        value: 'expanded',
        weight: 37,
        isControl: true,
      },
      {
        experimentId: exp3._id,
        name: 'Treatment (Compact)',
        value: 'compact',
        weight: 38,
        isControl: false,
      },
    ]);
    await this.metricModel.insertMany([
      {
        experimentId: exp3._id,
        metricKey: 'impressions',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp3._id,
        metricKey: 'ctr',
        isPrimary: true,
        isGuardrail: false,
      },
      {
        experimentId: exp3._id,
        metricKey: 'conversion',
        isPrimary: false,
        isGuardrail: false,
      },
    ]);

    // ── Experiment 4: Landing Hero ──────────────────────────────────────────────
    const exp4 = await this.experimentModel.create({
      name: 'Demo: Landing Hero Variant',
      flagKey: DEMO_FLAG_KEY_4,
      description: 'Old hero vs new video hero above the fold',
      hypothesis: 'Video hero increases signup rate',
      status: 'running',
      trafficAllocation: 60,
      priority: 2,
      startedAt: daysAgo(10),
      currentVersion: 1,
      rolledBack: false,
      ownerId: expUser.id,
      teamId: team._id,
    });
    const [ctrl4, trt4] = await this.variantModel.insertMany([
      {
        experimentId: exp4._id,
        name: 'Control (Old)',
        value: 'old',
        weight: 30,
        isControl: true,
      },
      {
        experimentId: exp4._id,
        name: 'Treatment (Video)',
        value: 'video',
        weight: 30,
        isControl: false,
      },
    ]);
    await this.metricModel.insertMany([
      {
        experimentId: exp4._id,
        metricKey: 'impressions',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp4._id,
        metricKey: 'ctr',
        isPrimary: true,
        isGuardrail: false,
      },
      {
        experimentId: exp4._id,
        metricKey: 'conversion',
        isPrimary: false,
        isGuardrail: false,
      },
    ]);

    // ── Experiment 5: Recommendations ─────────────────────────────────────────
    const exp5 = await this.experimentModel.create({
      name: 'Demo: Recommendations Algorithm',
      flagKey: DEMO_FLAG_KEY_5,
      description: 'Popular vs personalized recommendations',
      hypothesis: 'Personalized algo increases engagement and revenue',
      status: 'running',
      trafficAllocation: 65,
      priority: 1,
      startedAt: daysAgo(7),
      currentVersion: 1,
      rolledBack: false,
      ownerId: expUser.id,
      teamId: team._id,
    });
    const [ctrl5, trt5] = await this.variantModel.insertMany([
      {
        experimentId: exp5._id,
        name: 'Control (Popular)',
        value: 'popular',
        weight: 32,
        isControl: true,
      },
      {
        experimentId: exp5._id,
        name: 'Treatment (Personalized)',
        value: 'personalized',
        weight: 33,
        isControl: false,
      },
    ]);
    await this.metricModel.insertMany([
      {
        experimentId: exp5._id,
        metricKey: 'impressions',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp5._id,
        metricKey: 'ctr',
        isPrimary: true,
        isGuardrail: false,
      },
      {
        experimentId: exp5._id,
        metricKey: 'conversion',
        isPrimary: false,
        isGuardrail: false,
      },
      {
        experimentId: exp5._id,
        metricKey: 'revenue_per_user',
        isPrimary: false,
        isGuardrail: false,
      },
    ]);

    // ── Generate decisions & events ────────────────────────────────────────────
    const allDecisions: object[] = [];
    const eventRows: Array<{
      event_id: string;
      decision_id: string;
      event_type: string;
      timestamp: string;
      properties: string;
    }> = [];
    let eventSeq = 0;
    const makeId = () => `demo-event-${String(++eventSeq).padStart(6, '0')}`;

    // Helper: build decisions + events for one experiment/variant pair
    const buildVariantData = (params: {
      expId: Types.ObjectId;
      variantId: Types.ObjectId;
      flagKey: string;
      value: string;
      prefix: string;
      totalUsers: number;
      totalDays: number;
      ctrRate: number; // 0-1
      conversionRate: number; // 0-1
      errorRate: number; // 0-1
      avgPurchaseAmount: number;
    }) => {
      const {
        expId,
        variantId,
        flagKey,
        value,
        prefix,
        totalUsers,
        totalDays,
        ctrRate,
        conversionRate,
        errorRate,
        avgPurchaseAmount,
      } = params;

      const startMs = daysAgo(totalDays).getTime();
      const rangeMs = totalDays * 24 * 60 * 60 * 1000;

      for (let i = 0; i < totalUsers; i++) {
        const offsetMs = (i / totalUsers) * rangeMs;
        const baseTs = new Date(startMs + offsetMs);
        const idx = String(i + 1).padStart(4, '0');
        const decisionId = `${DECISION_ID_PREFIX}${prefix}-${idx}`;

        allDecisions.push({
          decisionId,
          subjectId: `demo-${prefix}-user-${idx}`,
          flagKey,
          value,
          source: 'experiment',
          experimentId: expId,
          variantId,
          createdAt: baseTs,
          updatedAt: baseTs,
        });

        // impression always
        eventRows.push({
          event_id: makeId(),
          decision_id: decisionId,
          event_type: 'impression',
          timestamp: baseTs.toISOString(),
          properties: '{}',
        });

        // click based on CTR
        if (i < Math.floor(totalUsers * ctrRate)) {
          eventRows.push({
            event_id: makeId(),
            decision_id: decisionId,
            event_type: 'click',
            timestamp: new Date(baseTs.getTime() + 4000).toISOString(),
            properties: '{}',
          });
        }

        // purchase based on conversion
        if (i < Math.floor(totalUsers * conversionRate)) {
          const jitter = (Math.sin(i) * 5).toFixed(2);
          const amount = (avgPurchaseAmount + parseFloat(jitter)).toFixed(2);
          eventRows.push({
            event_id: makeId(),
            decision_id: decisionId,
            event_type: 'purchase',
            timestamp: new Date(baseTs.getTime() + 25000).toISOString(),
            properties: JSON.stringify({ amount: parseFloat(amount) }),
          });
        }

        // error based on error rate
        if (i < Math.floor(totalUsers * errorRate)) {
          eventRows.push({
            event_id: makeId(),
            decision_id: decisionId,
            event_type: 'error',
            timestamp: new Date(baseTs.getTime() + 2000).toISOString(),
            properties: '{"error_code":500}',
          });
        }
      }
    };

    // Exp 1 — Button Color Test (600 users/variant, 21 days)
    buildVariantData({
      expId: exp1._id,
      variantId: ctrl1._id,
      flagKey: DEMO_FLAG_KEY,
      value: 'green',
      prefix: 'exp1-ctrl',
      totalUsers: 600,
      totalDays: 21,
      ctrRate: 0.6,
      conversionRate: 0.05,
      errorRate: 0.03,
      avgPurchaseAmount: 49.99,
    });
    buildVariantData({
      expId: exp1._id,
      variantId: trt1._id,
      flagKey: DEMO_FLAG_KEY,
      value: 'blue',
      prefix: 'exp1-trt',
      totalUsers: 600,
      totalDays: 21,
      ctrRate: 0.75,
      conversionRate: 0.08,
      errorRate: 0.02,
      avgPurchaseAmount: 54.99,
    });

    // Exp 2 — Checkout Flow Test (500 users/variant, 14 days)
    buildVariantData({
      expId: exp2._id,
      variantId: ctrl2._id,
      flagKey: DEMO_FLAG_KEY_2,
      value: 'v1',
      prefix: 'exp2-ctrl',
      totalUsers: 500,
      totalDays: 14,
      ctrRate: 0.55,
      conversionRate: 0.06,
      errorRate: 0.02,
      avgPurchaseAmount: 49.99,
    });
    buildVariantData({
      expId: exp2._id,
      variantId: trt2._id,
      flagKey: DEMO_FLAG_KEY_2,
      value: 'v2',
      prefix: 'exp2-trt',
      totalUsers: 500,
      totalDays: 14,
      ctrRate: 0.7,
      conversionRate: 0.1,
      errorRate: 0.01,
      avgPurchaseAmount: 69.99,
    });

    // Exp 3 — Search Results Layout (400 users/variant, 12 days)
    buildVariantData({
      expId: exp3._id,
      variantId: ctrl3._id,
      flagKey: DEMO_FLAG_KEY_3,
      value: 'expanded',
      prefix: 'exp3-ctrl',
      totalUsers: 400,
      totalDays: 12,
      ctrRate: 0.5,
      conversionRate: 0.04,
      errorRate: 0.02,
      avgPurchaseAmount: 42.0,
    });
    buildVariantData({
      expId: exp3._id,
      variantId: trt3._id,
      flagKey: DEMO_FLAG_KEY_3,
      value: 'compact',
      prefix: 'exp3-trt',
      totalUsers: 400,
      totalDays: 12,
      ctrRate: 0.62,
      conversionRate: 0.055,
      errorRate: 0.015,
      avgPurchaseAmount: 48.0,
    });

    // Exp 4 — Landing Hero (400 users/variant, 10 days)
    buildVariantData({
      expId: exp4._id,
      variantId: ctrl4._id,
      flagKey: DEMO_FLAG_KEY_4,
      value: 'old',
      prefix: 'exp4-ctrl',
      totalUsers: 400,
      totalDays: 10,
      ctrRate: 0.45,
      conversionRate: 0.03,
      errorRate: 0.025,
      avgPurchaseAmount: 39.99,
    });
    buildVariantData({
      expId: exp4._id,
      variantId: trt4._id,
      flagKey: DEMO_FLAG_KEY_4,
      value: 'video',
      prefix: 'exp4-trt',
      totalUsers: 400,
      totalDays: 10,
      ctrRate: 0.58,
      conversionRate: 0.065,
      errorRate: 0.01,
      avgPurchaseAmount: 44.99,
    });

    // Exp 5 — Recommendations (350 users/variant, 7 days)
    buildVariantData({
      expId: exp5._id,
      variantId: ctrl5._id,
      flagKey: DEMO_FLAG_KEY_5,
      value: 'popular',
      prefix: 'exp5-ctrl',
      totalUsers: 350,
      totalDays: 7,
      ctrRate: 0.48,
      conversionRate: 0.05,
      errorRate: 0.02,
      avgPurchaseAmount: 52.0,
    });
    buildVariantData({
      expId: exp5._id,
      variantId: trt5._id,
      flagKey: DEMO_FLAG_KEY_5,
      value: 'personalized',
      prefix: 'exp5-trt',
      totalUsers: 350,
      totalDays: 7,
      ctrRate: 0.65,
      conversionRate: 0.09,
      errorRate: 0.012,
      avgPurchaseAmount: 71.0,
    });

    // Add a few deliberate duplicates to populate the "duplicate" status in Data Quality
    const dupBase = eventRows[0];
    for (let i = 0; i < 5; i++) {
      eventRows.push({
        event_id: dupBase.event_id, // same event_id → ClickHouse ReplacingMergeTree deduplicates
        decision_id: dupBase.decision_id,
        event_type: dupBase.event_type,
        timestamp: dupBase.timestamp,
        properties: '{}',
      });
    }

    await this.decisionModel.insertMany(allDecisions);
    await this.clickhouse.insertEvents(eventRows);

    this.logger.log(
      `Demo seed complete: ${usersCount} users, 1 team, 5 flags, 5 experiments, ` +
        `${allDecisions.length} decisions, ${eventRows.length} events`,
    );

    return {
      message: 'Demo data seeded successfully',
      users: usersCount,
      team: true,
      flags: 5,
      experiments: 5,
      decisions: allDecisions.length,
      events: eventRows.length,
    };
  }

  async clear(): Promise<{ message: string }> {
    await this.clickhouse.deleteEventsByDecisionIdPrefix(DECISION_ID_PREFIX);

    await this.decisionModel.deleteMany({
      decisionId: new RegExp(`^${DECISION_ID_PREFIX}`),
    });

    const demoExperiments = await this.experimentModel.find({
      $or: [{ flagKey: /^demo_/ }, { name: /^Demo: / }],
    });
    const expIds = demoExperiments.map((e) => e._id);
    if (expIds.length > 0) {
      await this.metricModel.deleteMany({ experimentId: { $in: expIds } });
      await this.variantModel.deleteMany({ experimentId: { $in: expIds } });
      await this.experimentModel.deleteMany({ _id: { $in: expIds } });
    }

    await this.flagModel.deleteMany({ key: /^demo_/ });

    await this.teamModel.deleteOne({ name: DEMO_TEAM_NAME });

    await this.userModel.deleteMany({
      email: {
        $in: ['experimenter@demo.com', 'approver@demo.com', 'viewer@demo.com'],
      },
    });

    this.logger.log('Demo data cleared');

    return { message: 'Demo data cleared successfully' };
  }
}
