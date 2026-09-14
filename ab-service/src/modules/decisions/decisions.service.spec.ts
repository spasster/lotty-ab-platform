import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DecisionsService } from './decisions.service';
import { Decision } from './schemas/decision.schema';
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

const promToken = (name: string) => `PROM_METRIC_${name.toUpperCase()}`;

const mockFlag = (overrides = {}) => ({
  key: 'btn_color',
  type: 'string',
  defaultValue: 'green',
  status: 'active',
  ...overrides,
});

const mockExperiment = (overrides = {}) => ({
  _id: { toString: () => 'exp-001' },
  name: 'Test Experiment',
  flagKey: 'btn_color',
  status: 'running',
  trafficAllocation: 100,
  targetingExpression: null,
  priority: 0,
  ...overrides,
});

const mockVariants = () => [
  {
    _id: { toString: () => 'var-control' },
    name: 'control',
    value: 'green',
    weight: 50,
    isControl: true,
  },
  {
    _id: { toString: () => 'var-treatment' },
    name: 'treatment',
    value: 'blue',
    weight: 50,
    isControl: false,
  },
];

const mockCounter = { inc: jest.fn() };
const mockHistogram = { startTimer: jest.fn(() => jest.fn()) };

describe('DecisionsService', () => {
  let service: DecisionsService;
  let flagsService: { findByKey: jest.Mock };
  let experimentsService: {
    getActiveExperiments: jest.Mock;
    getVariants: jest.Mock;
  };
  let systemService: { getProtectionConfig: jest.Mock };
  let protectionService: {
    isOnCooldown: jest.Mock;
    getAvailableSlots: jest.Mock;
    isAlreadyEnrolled: jest.Mock;
    selectTopExperiments: jest.Mock;
    recordEnrollment: jest.Mock;
  };
  let decideCacheService: {
    get: jest.Mock;
    set: jest.Mock;
    ttlSeconds: number;
  };
  let decisionModel: { create: jest.Mock };

  beforeEach(async () => {
    flagsService = { findByKey: jest.fn() };
    experimentsService = {
      getActiveExperiments: jest.fn(),
      getVariants: jest.fn(),
    };
    systemService = { getProtectionConfig: jest.fn() };
    protectionService = {
      isOnCooldown: jest.fn(),
      getAvailableSlots: jest.fn(),
      isAlreadyEnrolled: jest.fn(),
      selectTopExperiments: jest.fn(),
      recordEnrollment: jest.fn(),
    };
    decideCacheService = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      ttlSeconds: 90,
    };
    decisionModel = { create: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DecisionsService,
        { provide: getModelToken(Decision.name), useValue: decisionModel },
        { provide: FlagsService, useValue: flagsService },
        { provide: ExperimentsService, useValue: experimentsService },
        { provide: SystemService, useValue: systemService },
        { provide: SubjectProtectionService, useValue: protectionService },
        { provide: DecideCacheService, useValue: decideCacheService },
        TargetingDslService,
        { provide: promToken(DECISIONS_TOTAL), useValue: mockCounter },
        { provide: promToken(DECIDE_DURATION), useValue: mockHistogram },
        { provide: promToken(PROTECTION_BLOCKED_TOTAL), useValue: mockCounter },
      ],
    }).compile();

    service = module.get<DecisionsService>(DecisionsService);
  });

  describe('decide — default value (no experiments)', () => {
    it('returns default when no active experiments exist', async () => {
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([]);

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(result.decisions).toHaveLength(1);
      expect(result.decisions[0].flagKey).toBe('btn_color');
      expect(result.decisions[0].value).toBe('green');
      expect(result.decisions[0].source).toBe('default');
      expect(result.decisions[0].decisionId).toMatch(/^dec_/);
    });

    it('returns default when only experiment is paused (TZ 2.5: paused does not issue value)', async () => {
      const pausedExperiment = mockExperiment({ status: 'paused' });
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([
        pausedExperiment,
      ]);

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(result.decisions).toHaveLength(1);
      expect(result.decisions[0].value).toBe('green');
      expect(result.decisions[0].source).toBe('default');
    });

    it('returns default for each flag when multiple flags requested', async () => {
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockImplementation((key: string) => {
        if (key === 'btn_color') return Promise.resolve(mockFlag());
        return Promise.resolve(
          mockFlag({ key: 'algo_rank', defaultValue: 'v1' }),
        );
      });
      experimentsService.getActiveExperiments.mockResolvedValue([]);

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color', 'algo_rank'],
      });

      expect(result.decisions).toHaveLength(2);
      expect(result.decisions[0].source).toBe('default');
      expect(result.decisions[1].source).toBe('default');
    });
  });

  describe('decide — experiment variant', () => {
    it('returns experiment variant when experiment is active and user is in segment', async () => {
      const experiment = mockExperiment();
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([experiment]);
      experimentsService.getVariants.mockResolvedValue(mockVariants());

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(result.decisions).toHaveLength(1);
      expect(result.decisions[0].source).toBe('experiment');
      expect(result.decisions[0].experimentId).toBe('exp-001');
      expect(result.decisions[0]).toHaveProperty('variantId');
      expect(result.decisions[0]).toHaveProperty('variantName');
    });
  });

  describe('decide — determinism', () => {
    it('returns the same variant for the same subjectId across repeated calls', async () => {
      const experiment = mockExperiment();
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([experiment]);
      experimentsService.getVariants.mockResolvedValue(mockVariants());

      const r1 = await service.decide({
        subjectId: 'sticky-user',
        flagKeys: ['btn_color'],
      });
      const r2 = await service.decide({
        subjectId: 'sticky-user',
        flagKeys: ['btn_color'],
      });

      expect(r1.decisions[0].variantName).toBe(r2.decisions[0].variantName);
    });
  });

  describe('decide — targeting rule rejects user', () => {
    it('returns default when user does not match targeting', async () => {
      const experiment = mockExperiment({
        targetingExpression: 'country IN ["KZ"]',
      });
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([experiment]);

      const result = await service.decide({
        subjectId: 'user-1',
        attributes: { country: 'DE' },
        flagKeys: ['btn_color'],
      });

      expect(result.decisions[0].source).toBe('default');
    });
  });

  describe('decide — protection: cooldown blocks participation', () => {
    it('returns default when subject is on cooldown', async () => {
      systemService.getProtectionConfig.mockResolvedValue({
        enabled: true,
        maxConcurrentExperiments: 3,
        cooldownTrigger: 5,
        cooldownDurationDays: 7,
        cooldownWindowDays: 30,
      });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      protectionService.isOnCooldown.mockResolvedValue(true);

      const result = await service.decide({
        subjectId: 'cooldown-user',
        flagKeys: ['btn_color'],
      });

      expect(result.decisions[0].source).toBe('default');
    });
  });

  describe('decide — protection: quota blocks participation', () => {
    it('returns default when subject has no free experiment slots', async () => {
      systemService.getProtectionConfig.mockResolvedValue({
        enabled: true,
        maxConcurrentExperiments: 3,
        cooldownTrigger: 5,
        cooldownDurationDays: 7,
        cooldownWindowDays: 30,
      });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      protectionService.isOnCooldown.mockResolvedValue(false);
      protectionService.getAvailableSlots.mockResolvedValue(0);

      const result = await service.decide({
        subjectId: 'overloaded-user',
        flagKeys: ['btn_color'],
      });

      expect(result.decisions[0].source).toBe('default');
    });
  });

  describe('decide — negative: unknown flag', () => {
    it('throws when flagKey does not exist', async () => {
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockRejectedValue(new Error('Flag not found'));

      await expect(
        service.decide({ subjectId: 'u1', flagKeys: ['nonexistent'] }),
      ).rejects.toThrow();
    });
  });

  describe('decide — cache', () => {
    it('on cache miss runs inner logic and stores response in cache', async () => {
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([]);
      decideCacheService.get.mockResolvedValue(null);

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(decideCacheService.get).toHaveBeenCalledWith(
        'user-1',
        'btn_color',
        {},
      );
      expect(flagsService.findByKey).toHaveBeenCalledWith('btn_color');
      expect(decideCacheService.set).toHaveBeenCalledWith(
        'user-1',
        'btn_color',
        {},
        expect.objectContaining({
          flagKey: 'btn_color',
          value: 'green',
          source: 'default',
          // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- Jest matcher
          decisionId: expect.stringMatching(/^dec_/),
        }),
        90,
      );
      expect(result.decisions[0].source).toBe('default');
    });

    it('on cache hit returns cached response and skips inner logic', async () => {
      const cached = {
        flagKey: 'btn_color',
        value: 'blue',
        decisionId: 'dec_cached_123',
        source: 'experiment' as const,
        experimentId: 'exp-001',
        variantId: 'var-treatment',
        variantName: 'treatment',
      };
      decideCacheService.get.mockResolvedValue(cached);

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(decideCacheService.get).toHaveBeenCalledWith(
        'user-1',
        'btn_color',
        {},
      );
      expect(flagsService.findByKey).not.toHaveBeenCalled();
      expect(decideCacheService.set).not.toHaveBeenCalled();
      expect(result.decisions[0]).toEqual(cached);
    });

    it('when cache disabled (ttlSeconds 0) does not call get or set', async () => {
      decideCacheService.ttlSeconds = 0;
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([]);

      await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(decideCacheService.get).not.toHaveBeenCalled();
      expect(decideCacheService.set).not.toHaveBeenCalled();
      expect(flagsService.findByKey).toHaveBeenCalledWith('btn_color');
    });

    it('on cache get error falls back to inner logic', async () => {
      decideCacheService.get.mockRejectedValue(
        new Error('Redis connection lost'),
      );
      systemService.getProtectionConfig.mockResolvedValue({ enabled: false });
      flagsService.findByKey.mockResolvedValue(mockFlag());
      experimentsService.getActiveExperiments.mockResolvedValue([]);

      const result = await service.decide({
        subjectId: 'user-1',
        flagKeys: ['btn_color'],
      });

      expect(result.decisions[0].source).toBe('default');
      expect(result.decisions[0].value).toBe('green');
      expect(flagsService.findByKey).toHaveBeenCalledWith('btn_color');
    });
  });
});
