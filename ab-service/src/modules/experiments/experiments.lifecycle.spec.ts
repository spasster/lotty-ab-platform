import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException } from '@nestjs/common';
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
import { MetricsService } from '../metrics/metrics.service';
import { MetricPresetsService } from '../metrics/metric-presets.service';
import { NotificationsService } from '../notifications/notifications.service';
import { LearningsService } from '../learnings/learnings.service';
import { SystemService } from '../system/system.service';
import { TargetingDslService } from '../targeting-dsl/targeting-dsl.service';

const makeExperiment = (status: string, overrides = {}) => ({
  _id: { toString: () => 'exp-001' },
  name: 'Test',
  flagKey: 'btn_color',
  status,
  currentVersion: 1,
  trafficAllocation: 50,
  ownerId: 'owner-1',
  teamId: null,
  startedAt: null,
  save: jest.fn().mockResolvedValue(undefined),
  toObject: jest.fn().mockReturnValue({}),
  ...overrides,
});

const noop = jest.fn().mockResolvedValue(undefined);

describe('ExperimentsService — lifecycle negative tests', () => {
  let service: ExperimentsService;
  let experimentModel: Record<string, jest.Mock>;

  beforeEach(async () => {
    experimentModel = {
      findById: jest.fn(),
      create: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExperimentsService,
        { provide: getModelToken(Experiment.name), useValue: experimentModel },
        {
          provide: getModelToken(ExperimentVariant.name),
          useValue: {
            insertMany: noop,
            find: jest
              .fn()
              .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
          },
        },
        {
          provide: getModelToken(ExperimentMetric.name),
          useValue: {
            insertMany: noop,
            find: jest
              .fn()
              .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
            deleteMany: noop,
          },
        },
        {
          provide: getModelToken(ExperimentReview.name),
          useValue: {
            create: noop,
            find: jest
              .fn()
              .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
            countDocuments: jest
              .fn()
              .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
            deleteMany: noop,
          },
        },
        {
          provide: getModelToken(ExperimentChangelog.name),
          useValue: {
            create: noop,
            find: jest.fn().mockReturnValue({
              sort: jest
                .fn()
                .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
            }),
          },
        },
        {
          provide: getModelToken(ExperimentSnapshot.name),
          useValue: {
            create: noop,
            find: jest.fn().mockReturnValue({
              sort: jest
                .fn()
                .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
            }),
            findOne: jest
              .fn()
              .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
          },
        },
        {
          provide: getModelToken(Team.name),
          useValue: { findById: jest.fn().mockResolvedValue(null) },
        },
        {
          provide: getModelToken(User.name),
          useValue: {
            findById: jest.fn().mockResolvedValue({ role: 'admin' }),
          },
        },
        { provide: FlagsService, useValue: { findByKey: jest.fn() } },
        {
          provide: MetricsService,
          useValue: { findByKey: jest.fn(), getCoreMetrics: jest.fn() },
        },
        { provide: MetricPresetsService, useValue: { findByKey: jest.fn() } },
        { provide: NotificationsService, useValue: { send: noop } },
        {
          provide: LearningsService,
          useValue: {
            createOrUpdateFromComplete: noop,
            ensureLearningFilledForComplete: noop,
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

    service = module.get<ExperimentsService>(ExperimentsService);
  });

  const mockFindById = (exp: ReturnType<typeof makeExperiment>) => {
    experimentModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(exp),
    });
  };

  describe('start — can only start from approved', () => {
    const adminUserId = 'admin-user-id';

    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(service.start('exp-001', adminUserId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws when experiment is already running', async () => {
      mockFindById(makeExperiment('running'));
      await expect(service.start('exp-001', adminUserId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws when experiment is in review', async () => {
      mockFindById(makeExperiment('review'));
      await expect(service.start('exp-001', adminUserId)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('pause — can only pause running', () => {
    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(service.pause('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws when experiment is already paused', async () => {
      mockFindById(makeExperiment('paused'));
      await expect(service.pause('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('resume — can only resume paused', () => {
    it('throws when experiment is running', async () => {
      mockFindById(makeExperiment('running'));
      await expect(service.resume('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(service.resume('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('requestReview — only from draft', () => {
    it('throws when experiment is running', async () => {
      mockFindById(makeExperiment('running'));
      await expect(service.requestReview('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws when experiment is already in review', async () => {
      mockFindById(makeExperiment('review'));
      await expect(service.requestReview('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('approve — only from review', () => {
    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(service.approve('exp-001', 'approver-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('reject — only from review', () => {
    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(
        service.reject('exp-001', 'approver-1', 'bad design'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('complete — only running or paused', () => {
    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(
        service.complete('exp-001', {
          decision: 'no_effect',
          comment: 'no diff',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws when experiment is in review', async () => {
      mockFindById(makeExperiment('review'));
      await expect(
        service.complete('exp-001', {
          decision: 'rollback',
          comment: 'issues found',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('archive — only from completed', () => {
    it('throws when experiment is running', async () => {
      mockFindById(makeExperiment('running'));
      await expect(service.archive('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('revise — only from rejected', () => {
    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(service.revise('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws when experiment is running', async () => {
      mockFindById(makeExperiment('running'));
      await expect(service.revise('exp-001')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('requestRework — only from review', () => {
    it('throws when experiment is in draft', async () => {
      mockFindById(makeExperiment('draft'));
      await expect(
        service.requestRework('exp-001', 'approver-1', 'needs changes'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findById — invalid id', () => {
    it('throws BadRequestException for invalid ObjectId', async () => {
      await expect(service.findById('nonexistent')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
