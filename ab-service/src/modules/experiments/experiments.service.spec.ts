import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ExperimentsService } from './experiments.service';
import { Experiment } from './schemas/experiment.schema';
import { ExperimentVariant } from './schemas/experiment-variant.schema';
import { ExperimentMetric } from './schemas/experiment-metric.schema';
import { ExperimentReview } from './schemas/experiment-review.schema';
import { ExperimentChangelog } from './schemas/experiment-changelog.schema';
import { ExperimentSnapshot } from './schemas/experiment-snapshot.schema';
import { Team } from '../teams/schemas/team.schema';
import { User } from '../users/schemas/user.schema';
import { FlagsService } from '../flags/flags.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MetricsService } from '../metrics/metrics.service';
import { MetricPresetsService } from '../metrics/metric-presets.service';
import { TargetingDslService } from '../targeting-dsl/targeting-dsl.service';
import { LearningsService } from '../learnings/learnings.service';
import { SystemService } from '../system/system.service';
import { CreateExperimentDto } from './dto/create-experiment.dto';

const noopModelBase = {
  create: jest.fn().mockResolvedValue({}),
  find: jest.fn().mockReturnValue({
    exec: jest.fn().mockResolvedValue([]),
    sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
  }),
  findById: jest
    .fn()
    .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  findOne: jest
    .fn()
    .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  countDocuments: jest
    .fn()
    .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
  deleteMany: jest.fn().mockResolvedValue({}),
};

describe('ExperimentsService', () => {
  let service: ExperimentsService;
  let experimentModel: {
    create: jest.Mock;
    findById: jest.Mock;
    find: jest.Mock;
  };
  let variantModel: { insertMany: jest.Mock; find: jest.Mock };
  let experimentMetricModel: { insertMany: jest.Mock; find: jest.Mock };
  let userModelMock: { findById: jest.Mock };
  let flagsService: { findByKey: jest.Mock };
  let metricsService: { findByKey: jest.Mock };
  let metricPresetsService: { findByKey: jest.Mock };
  let learningsServiceMock: {
    createOrUpdateFromComplete: jest.Mock;
    ensureLearningFilledForComplete: jest.Mock;
  };

  const mockFlag = {
    key: 'test-flag',
    recommendedMetrics: undefined,
  };

  beforeEach(async () => {
    const experimentId = new Types.ObjectId();
    experimentModel = {
      create: jest.fn().mockResolvedValue({ _id: experimentId }),
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
      find: jest.fn().mockReturnValue({
        sort: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      }),
    };
    variantModel = {
      insertMany: jest.fn().mockResolvedValue([]),
      find: jest.fn().mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      }),
    };
    experimentMetricModel = {
      insertMany: jest.fn().mockResolvedValue([]),
      find: jest.fn().mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        exec: jest.fn().mockResolvedValue([]),
      }),
    };
    flagsService = { findByKey: jest.fn().mockResolvedValue(mockFlag) };
    metricsService = { findByKey: jest.fn().mockResolvedValue({}) };
    metricPresetsService = { findByKey: jest.fn().mockResolvedValue({}) };
    learningsServiceMock = {
      createOrUpdateFromComplete: jest.fn().mockResolvedValue({}),
      ensureLearningFilledForComplete: jest.fn().mockResolvedValue(undefined),
    };

    userModelMock = {
      create: jest.fn().mockResolvedValue({}),
      find: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
        sort: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      }),
      findById: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      findOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      countDocuments: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
      deleteMany: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExperimentsService,
        { provide: getModelToken(Experiment.name), useValue: experimentModel },
        {
          provide: getModelToken(ExperimentVariant.name),
          useValue: variantModel,
        },
        {
          provide: getModelToken(ExperimentMetric.name),
          useValue: experimentMetricModel,
        },
        {
          provide: getModelToken(ExperimentReview.name),
          useValue: noopModelBase,
        },
        {
          provide: getModelToken(ExperimentChangelog.name),
          useValue: noopModelBase,
        },
        {
          provide: getModelToken(ExperimentSnapshot.name),
          useValue: noopModelBase,
        },
        { provide: getModelToken(Team.name), useValue: noopModelBase },
        { provide: getModelToken(User.name), useValue: userModelMock },
        { provide: FlagsService, useValue: flagsService },
        { provide: MetricsService, useValue: metricsService },
        { provide: MetricPresetsService, useValue: metricPresetsService },
        {
          provide: NotificationsService,
          useValue: { send: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: LearningsService,
          useValue: learningsServiceMock,
        },
        {
          provide: SystemService,
          useValue: {
            getLearningPolicy: jest
              .fn()
              .mockResolvedValue({ requireLearningBeforeComplete: false }),
          },
        },
        TargetingDslService,
      ],
    }).compile();

    service = module.get<ExperimentsService>(ExperimentsService);
    jest.clearAllMocks();
  });

  describe('create - variant validation', () => {
    it('should throw when no variant has isControl: true', async () => {
      const dto: CreateExperimentDto = {
        name: 'Test',
        flagKey: 'test-flag',
        trafficAllocation: 100,
        variants: [
          { name: 'A', value: 'a', weight: 50, isControl: false },
          { name: 'B', value: 'b', weight: 50, isControl: false },
        ],
      };
      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(dto)).rejects.toThrow(
        'Exactly one variant must have isControl: true',
      );
      expect(flagsService.findByKey).not.toHaveBeenCalled();
    });

    it('should throw when more than one variant has isControl: true', async () => {
      const dto: CreateExperimentDto = {
        name: 'Test',
        flagKey: 'test-flag',
        trafficAllocation: 100,
        variants: [
          { name: 'A', value: 'a', weight: 50, isControl: true },
          { name: 'B', value: 'b', weight: 50, isControl: true },
        ],
      };
      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(dto)).rejects.toThrow(
        'Exactly one variant must have isControl: true',
      );
    });

    it('should throw when sum of variant weights does not equal trafficAllocation', async () => {
      const dto: CreateExperimentDto = {
        name: 'Test',
        flagKey: 'test-flag',
        trafficAllocation: 100,
        variants: [
          { name: 'Control', value: 'c', weight: 40, isControl: true },
          { name: 'B', value: 'b', weight: 30, isControl: false },
        ],
      };
      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(dto)).rejects.toThrow(
        'Sum of variant weights',
      );
      await expect(service.create(dto)).rejects.toThrow(
        'must equal trafficAllocation',
      );
    });
  });

  describe('create - success', () => {
    it('should create experiment, variants and metrics when dto is valid', async () => {
      const ownerId = new Types.ObjectId().toString();
      const dto: CreateExperimentDto = {
        name: 'Test Experiment',
        flagKey: 'test-flag',
        trafficAllocation: 100,
        variants: [
          { name: 'Control', value: 'control', weight: 50, isControl: true },
          { name: 'Variant B', value: 'b', weight: 50, isControl: false },
        ],
      };

      const result = await service.create(dto, ownerId);

      expect(flagsService.findByKey).toHaveBeenCalledWith('test-flag');
      expect(experimentModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: dto.name,
          flagKey: dto.flagKey,
          status: 'draft',
          trafficAllocation: 100,
        }),
      );
      expect(variantModel.insertMany).toHaveBeenCalled();
      expect(experimentMetricModel.insertMany).toHaveBeenCalled();
      expect(metricsService.findByKey).toHaveBeenCalledWith('ctr');
      expect(metricsService.findByKey).toHaveBeenCalledWith('error_rate');
      expect(result).toBeDefined();
      expect(result._id).toBeDefined();
    });

    it('should persist hypothesis and tags when provided in DTO', async () => {
      const ownerId = new Types.ObjectId().toString();
      const dto: CreateExperimentDto = {
        name: 'Test With Hypothesis',
        flagKey: 'test-flag',
        trafficAllocation: 100,
        hypothesis: 'Red button increases CTR',
        tags: ['ui', 'ctr'],
        variants: [
          { name: 'Control', value: 'control', weight: 50, isControl: true },
          { name: 'Variant B', value: 'b', weight: 50, isControl: false },
        ],
      };

      await service.create(dto, ownerId);

      expect(experimentModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: dto.name,
          flagKey: dto.flagKey,
          hypothesis: dto.hypothesis,
          tags: dto.tags,
        }),
      );
    });
  });

  describe('start', () => {
    const adminUserId = new Types.ObjectId().toString();

    beforeEach(() => {
      userModelMock.findById.mockResolvedValue({
        _id: adminUserId,
        role: 'admin',
      });
    });

    it('should throw when experiment status is not approved', async () => {
      const experimentDoc = {
        _id: new Types.ObjectId(),
        status: 'draft',
        flagKey: 'test-flag',
        teamId: null,
        save: jest.fn(),
      };
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experimentDoc),
      });

      await expect(
        service.start(experimentDoc._id.toString(), adminUserId),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.start(experimentDoc._id.toString(), adminUserId),
      ).rejects.toThrow(
        'Experiment can only be started from status "approved"',
      );
      expect(experimentDoc.save).not.toHaveBeenCalled();
    });

    it('should throw ConflictException when another experiment for same flag is running or paused', async () => {
      const experimentDoc = {
        _id: new Types.ObjectId(),
        status: 'approved',
        flagKey: 'my-flag',
        teamId: null,
        startedAt: undefined,
        save: jest.fn().mockRejectedValue({ code: 11000 }),
      };
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experimentDoc),
      });

      try {
        await service.start(experimentDoc._id.toString(), adminUserId);
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as Error).message).toContain(
          'Another experiment for flag "my-flag" is already running or paused',
        );
        return;
      }
      throw new Error('Expected ConflictException to be thrown');
    });
  });

  describe('getActiveExperiments', () => {
    it('returns experiments with running or paused status for flag', async () => {
      const experiments = [
        { _id: new Types.ObjectId(), flagKey: 'my-flag', status: 'running' },
      ];
      experimentModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(experiments),
        }),
      });

      const result = await service.getActiveExperiments('my-flag');

      expect(result).toEqual(experiments);
      expect(experimentModel.find).toHaveBeenCalledWith({
        flagKey: 'my-flag',
        status: { $in: ['running', 'paused'] },
      });
    });
  });

  describe('complete', () => {
    it('calls createOrUpdateFromComplete after saving experiment', async () => {
      const expId = new Types.ObjectId();
      const winnerId = new Types.ObjectId();
      const experiment = {
        _id: expId,
        status: 'running',
        name: 'Test Exp',
        flagKey: 'test-flag',
        ownerId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const variants = [
        { _id: new Types.ObjectId(), name: 'Control', isControl: true },
        { _id: winnerId, name: 'Winner', isControl: false },
      ];
      const metrics: any[] = [];
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experiment),
      });
      variantModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(variants),
        }),
      });
      experimentMetricModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue(metrics),
      });

      const dto = {
        decision: 'rollout_winner' as const,
        comment: 'Won',
        winnerVariantId: winnerId.toString(),
      };
      const userId = new Types.ObjectId().toString();

      await service.complete(expId.toString(), dto, userId);

      expect(experiment.status).toBe('completed');
      expect(experiment.save).toHaveBeenCalled();
      expect(
        learningsServiceMock.createOrUpdateFromComplete,
      ).toHaveBeenCalledTimes(1);
      expect(
        learningsServiceMock.createOrUpdateFromComplete,
      ).toHaveBeenCalledWith(experiment, variants, metrics, dto, userId);
    });
  });

  describe('getVariants', () => {
    it('returns variants for experiment', async () => {
      const expId = new Types.ObjectId();
      const experiment = { _id: expId };
      const variants = [
        { _id: new Types.ObjectId(), name: 'control', experimentId: expId },
        { _id: new Types.ObjectId(), name: 'treatment', experimentId: expId },
      ];
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experiment),
      });
      variantModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(variants),
        }),
      });

      const result = await service.getVariants(expId.toString());

      expect(result).toEqual(variants);
      expect(variantModel.find).toHaveBeenCalledWith({
        experimentId: expId,
      });
    });

    it('throws BadRequestException for invalid experiment id', async () => {
      await expect(service.getVariants('invalid')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getChangelog', () => {
    it('returns changelog entries sorted by createdAt desc', async () => {
      const expId = new Types.ObjectId();
      const experiment = { _id: expId };
      const changelog = [
        { action: 'paused', createdAt: new Date() },
        { action: 'started', createdAt: new Date() },
      ];
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experiment),
      });
      const changelogModelMock = {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(changelog),
            }),
          }),
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ExperimentsService,
          {
            provide: getModelToken(Experiment.name),
            useValue: experimentModel,
          },
          {
            provide: getModelToken(ExperimentVariant.name),
            useValue: variantModel,
          },
          {
            provide: getModelToken(ExperimentMetric.name),
            useValue: experimentMetricModel,
          },
          {
            provide: getModelToken(ExperimentReview.name),
            useValue: noopModelBase,
          },
          {
            provide: getModelToken(ExperimentChangelog.name),
            useValue: changelogModelMock,
          },
          {
            provide: getModelToken(ExperimentSnapshot.name),
            useValue: noopModelBase,
          },
          { provide: getModelToken(Team.name), useValue: noopModelBase },
          { provide: getModelToken(User.name), useValue: userModelMock },
          { provide: FlagsService, useValue: flagsService },
          { provide: MetricsService, useValue: metricsService },
          { provide: MetricPresetsService, useValue: metricPresetsService },
          {
            provide: NotificationsService,
            useValue: { send: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: LearningsService,
            useValue: {
              createOrUpdateFromComplete: jest.fn().mockResolvedValue({}),
              ensureLearningFilledForComplete: jest
                .fn()
                .mockResolvedValue(undefined),
            },
          },
          {
            provide: SystemService,
            useValue: {
              getLearningPolicy: jest
                .fn()
                .mockResolvedValue({ requireLearningBeforeComplete: false }),
            },
          },
          TargetingDslService,
        ],
      }).compile();
      const svc = moduleRef.get<ExperimentsService>(ExperimentsService);

      const result = await svc.getChangelog(expId.toString());

      expect(result).toEqual(changelog);
    });
  });

  describe('getReviews', () => {
    it('returns reviews for experiment', async () => {
      const expId = new Types.ObjectId();
      const experiment = { _id: expId };
      const reviews = [
        { action: 'approved', reviewerId: new Types.ObjectId() },
      ];
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experiment),
      });
      const reviewModelMock = {
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(reviews),
            }),
          }),
        }),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          ExperimentsService,
          {
            provide: getModelToken(Experiment.name),
            useValue: experimentModel,
          },
          {
            provide: getModelToken(ExperimentVariant.name),
            useValue: variantModel,
          },
          {
            provide: getModelToken(ExperimentMetric.name),
            useValue: experimentMetricModel,
          },
          {
            provide: getModelToken(ExperimentReview.name),
            useValue: reviewModelMock,
          },
          {
            provide: getModelToken(ExperimentChangelog.name),
            useValue: noopModelBase,
          },
          {
            provide: getModelToken(ExperimentSnapshot.name),
            useValue: noopModelBase,
          },
          { provide: getModelToken(Team.name), useValue: noopModelBase },
          { provide: getModelToken(User.name), useValue: userModelMock },
          { provide: FlagsService, useValue: flagsService },
          { provide: MetricsService, useValue: metricsService },
          { provide: MetricPresetsService, useValue: metricPresetsService },
          {
            provide: NotificationsService,
            useValue: { send: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: LearningsService,
            useValue: {
              createOrUpdateFromComplete: jest.fn().mockResolvedValue({}),
              ensureLearningFilledForComplete: jest
                .fn()
                .mockResolvedValue(undefined),
            },
          },
          {
            provide: SystemService,
            useValue: {
              getLearningPolicy: jest
                .fn()
                .mockResolvedValue({ requireLearningBeforeComplete: false }),
            },
          },
          TargetingDslService,
        ],
      }).compile();
      const svc = moduleRef.get<ExperimentsService>(ExperimentsService);

      const result = await svc.getReviews(expId.toString());

      expect(result).toEqual(reviews);
    });
  });

  describe('pause (success)', () => {
    it('transitions running to paused and logs changelog', async () => {
      const expId = new Types.ObjectId();
      const experiment = {
        _id: expId,
        status: 'running',
        name: 'Test',
        ownerId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experiment),
      });
      const changelogCreate = jest.fn().mockResolvedValue({});
      const noopWithCreate = {
        ...noopModelBase,
        create: changelogCreate,
      };

      const moduleRef = await Test.createTestingModule({
        providers: [
          ExperimentsService,
          {
            provide: getModelToken(Experiment.name),
            useValue: experimentModel,
          },
          {
            provide: getModelToken(ExperimentVariant.name),
            useValue: variantModel,
          },
          {
            provide: getModelToken(ExperimentMetric.name),
            useValue: experimentMetricModel,
          },
          {
            provide: getModelToken(ExperimentReview.name),
            useValue: noopModelBase,
          },
          {
            provide: getModelToken(ExperimentChangelog.name),
            useValue: noopWithCreate,
          },
          {
            provide: getModelToken(ExperimentSnapshot.name),
            useValue: noopModelBase,
          },
          { provide: getModelToken(Team.name), useValue: noopModelBase },
          { provide: getModelToken(User.name), useValue: userModelMock },
          { provide: FlagsService, useValue: flagsService },
          { provide: MetricsService, useValue: metricsService },
          { provide: MetricPresetsService, useValue: metricPresetsService },
          {
            provide: NotificationsService,
            useValue: { send: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: LearningsService,
            useValue: {
              createOrUpdateFromComplete: jest.fn().mockResolvedValue({}),
              ensureLearningFilledForComplete: jest
                .fn()
                .mockResolvedValue(undefined),
            },
          },
          {
            provide: SystemService,
            useValue: {
              getLearningPolicy: jest
                .fn()
                .mockResolvedValue({ requireLearningBeforeComplete: false }),
            },
          },
          TargetingDslService,
        ],
      }).compile();
      const svc = moduleRef.get<ExperimentsService>(ExperimentsService);

      const result = await svc.pause(expId.toString(), 'reason');

      expect(experiment.status).toBe('paused');
      expect(experiment.save).toHaveBeenCalled();
      expect(changelogCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          experimentId: expId,
          action: 'paused',
          comment: 'reason',
        }),
      );
      expect(result).toEqual(experiment);
    });
  });

  describe('resume (success)', () => {
    it('transitions paused to running', async () => {
      const expId = new Types.ObjectId();
      const experiment = {
        _id: expId,
        status: 'paused',
        name: 'Test',
        flagKey: 'test-flag',
        ownerId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      experimentModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(experiment),
      });
      const changelogCreate = jest.fn().mockResolvedValue({});
      const noopWithCreate = {
        ...noopModelBase,
        create: changelogCreate,
      };

      const moduleRef = await Test.createTestingModule({
        providers: [
          ExperimentsService,
          {
            provide: getModelToken(Experiment.name),
            useValue: experimentModel,
          },
          {
            provide: getModelToken(ExperimentVariant.name),
            useValue: variantModel,
          },
          {
            provide: getModelToken(ExperimentMetric.name),
            useValue: experimentMetricModel,
          },
          {
            provide: getModelToken(ExperimentReview.name),
            useValue: noopModelBase,
          },
          {
            provide: getModelToken(ExperimentChangelog.name),
            useValue: noopWithCreate,
          },
          {
            provide: getModelToken(ExperimentSnapshot.name),
            useValue: noopModelBase,
          },
          { provide: getModelToken(Team.name), useValue: noopModelBase },
          { provide: getModelToken(User.name), useValue: userModelMock },
          { provide: FlagsService, useValue: flagsService },
          { provide: MetricsService, useValue: metricsService },
          { provide: MetricPresetsService, useValue: metricPresetsService },
          {
            provide: NotificationsService,
            useValue: { send: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: LearningsService,
            useValue: {
              createOrUpdateFromComplete: jest.fn().mockResolvedValue({}),
              ensureLearningFilledForComplete: jest
                .fn()
                .mockResolvedValue(undefined),
            },
          },
          {
            provide: SystemService,
            useValue: {
              getLearningPolicy: jest
                .fn()
                .mockResolvedValue({ requireLearningBeforeComplete: false }),
            },
          },
          TargetingDslService,
        ],
      }).compile();
      const svc = moduleRef.get<ExperimentsService>(ExperimentsService);

      const result = await svc.resume(expId.toString());

      expect(experiment.status).toBe('running');
      expect(experiment.save).toHaveBeenCalled();
      expect(changelogCreate).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'resumed' }),
      );
      expect(result).toEqual(experiment);
    });
  });
});
