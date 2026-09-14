/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { LearningsService } from './learnings.service';
import { ExperimentLearning } from './schemas/experiment-learning.schema';
import { ExperimentChangelog } from '../experiments/schemas/experiment-changelog.schema';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { UpdateLearningDto } from './dto/update-learning.dto';
import { QueryLearningsDto } from './dto/query-learnings.dto';

const expId = new Types.ObjectId();
const mockExperiment = {
  _id: expId,
  name: 'Test Experiment',
  flagKey: 'test_flag',
  completionDecision: 'rollout_winner',
  completionComment: 'Won',
  ownerId: new Types.ObjectId(),
  targetingExpression: 'userId in ["u1"]',
} as any;

const mockVariants = [
  { name: 'Control', value: 'c', isControl: true },
  { name: 'B', value: 'b', isControl: false },
] as any[];

const mockMetrics = [
  { metricKey: 'ctr', isPrimary: true, isGuardrail: false },
  {
    metricKey: 'error_rate',
    isGuardrail: true,
    threshold: 0.05,
    action: 'pause',
  },
] as any[];

describe('LearningsService', () => {
  let service: LearningsService;
  let learningModel: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
  };
  let changelogModel: { create: jest.Mock };
  let guardrailsService: { getTriggerCountForExperiment: jest.Mock };

  beforeEach(async () => {
    learningModel = {
      findOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        }),
      }),
      create: jest.fn().mockImplementation((payload) =>
        Promise.resolve({
          ...payload,
          _id: new Types.ObjectId(),
          save: jest.fn().mockResolvedValue(undefined),
        }),
      ),
    };

    changelogModel = { create: jest.fn().mockResolvedValue({}) };
    guardrailsService = {
      getTriggerCountForExperiment: jest.fn().mockResolvedValue(0),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LearningsService,
        {
          provide: getModelToken(ExperimentLearning.name),
          useValue: learningModel,
        },
        {
          provide: getModelToken(ExperimentChangelog.name),
          useValue: changelogModel,
        },
        { provide: GuardrailsService, useValue: guardrailsService },
      ],
    }).compile();

    service = module.get<LearningsService>(LearningsService);
    jest.clearAllMocks();
  });

  describe('createOrUpdateFromComplete', () => {
    it('creates new learning with data from experiment only (DTO has no learning fields)', async () => {
      const experimentWithLearning = {
        ...mockExperiment,
        hypothesis: 'Button color increases CTR',
        tags: ['ui', 'button'],
        notes: 'Shipped',
        reportUrl: 'https://report',
        ticketUrl: 'https://ticket',
      };
      const dto = { decision: 'rollout_winner' as const, comment: 'Won' };
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await service.createOrUpdateFromComplete(
        experimentWithLearning,
        mockVariants,
        mockMetrics,
        dto,
        new Types.ObjectId().toString(),
      );

      expect(learningModel.create).toHaveBeenCalledTimes(1);
      const payload = learningModel.create.mock.calls[0][0];
      expect(payload.experimentId).toEqual(expId);
      expect(payload.experimentName).toBe('Test Experiment');
      expect(payload.hypothesis).toBe(experimentWithLearning.hypothesis);
      expect(payload.primaryMetricKey).toBe('ctr');
      expect(payload.result).toBe('rollout_winner');
      expect(payload.context?.flagKey).toBe('test_flag');
      expect(payload.context?.tags).toEqual(['ui', 'button']);
      expect(payload.guardrailsSummary).toHaveLength(1);
      expect(payload.guardrailsSummary[0].metricKey).toBe('error_rate');
      expect(payload.notes).toBe('Shipped');
      expect(payload.links?.reportUrl).toBe('https://report');
      expect(payload.links?.ticketUrl).toBe('https://ticket');
    });

    it('uses experiment hypothesis, tags and notes (complete DTO has no learning fields)', async () => {
      const experimentWithLearning = {
        ...mockExperiment,
        hypothesis: 'Hypothesis set at experiment creation',
        tags: ['created-at-create', 'demo'],
        notes: 'Notes at create',
      };
      const dto = { decision: 'no_effect' as const, comment: 'No difference' };
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await service.createOrUpdateFromComplete(
        experimentWithLearning,
        mockVariants,
        mockMetrics,
        dto,
        new Types.ObjectId().toString(),
      );

      expect(learningModel.create).toHaveBeenCalledTimes(1);
      const payload = learningModel.create.mock.calls[0][0];
      expect(payload.hypothesis).toBe(experimentWithLearning.hypothesis);
      expect(payload.context?.tags).toEqual(experimentWithLearning.tags);
      expect(payload.notes).toBe('Notes at create');
    });

    it('updates existing learning when one exists (data from experiment)', async () => {
      const existing = {
        _id: new Types.ObjectId(),
        experimentId: expId,
        experimentName: 'Old',
        hypothesis: 'Old hyp',
        save: jest.fn().mockResolvedValue(undefined),
      };
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(existing),
      });
      const experimentWithNewHyp = { ...mockExperiment, hypothesis: 'New hyp' };
      const dto = { decision: 'rollout_winner' as const, comment: 'Done' };

      await service.createOrUpdateFromComplete(
        experimentWithNewHyp,
        mockVariants,
        mockMetrics,
        dto,
        undefined,
      );

      expect(learningModel.create).not.toHaveBeenCalled();
      expect(existing.experimentName).toBe('Test Experiment');
      expect(existing.hypothesis).toBe('New hyp');
      expect(existing.save).toHaveBeenCalled();
    });
  });

  describe('findOneByExperimentId', () => {
    it('throws BadRequestException for invalid experiment id', async () => {
      await expect(service.findOneByExperimentId('invalid')).rejects.toThrow(
        BadRequestException,
      );
      expect(learningModel.findOne).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when learning not found', async () => {
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.findOneByExperimentId(expId.toString()),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.findOneByExperimentId(expId.toString()),
      ).rejects.toThrow(/Learning not found for experiment/);
    });

    it('returns learning when found', async () => {
      const doc = { experimentId: expId, hypothesis: 'Test' };
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(doc),
      });

      const result = await service.findOneByExperimentId(expId.toString());
      expect(result).toEqual(doc);
    });
  });

  describe('update', () => {
    it('updates learning and writes changelog', async () => {
      const learning = {
        experimentId: expId,
        hypothesis: 'Old',
        context: {},
        links: {},
        updatedBy: undefined,
        save: jest.fn().mockResolvedValue(undefined),
      };
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(learning),
      });

      const dto: UpdateLearningDto = { hypothesis: 'Updated', notes: 'Done' };
      await service.update(
        expId.toString(),
        dto,
        new Types.ObjectId().toString(),
      );

      expect(learning.hypothesis).toBe('Updated');
      expect(learning.notes).toBe('Done');
      expect(learning.save).toHaveBeenCalled();
      expect(changelogModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'learning_updated',
          experimentId: expId,
        }),
      );
    });
  });

  describe('findAll', () => {
    it('applies filters when no search', async () => {
      const query: QueryLearningsDto = {
        flagKey: 'test_flag',
        result: 'rollout_winner',
      };
      const exec = jest.fn().mockResolvedValue([{ experimentId: expId }]);
      learningModel.find.mockReturnValue({
        sort: jest
          .fn()
          .mockReturnValue({ lean: jest.fn().mockReturnValue({ exec }) }),
      });

      await service.findAll(query);

      expect(learningModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          'context.flagKey': 'test_flag',
          result: 'rollout_winner',
        }),
      );
      expect(exec).toHaveBeenCalled();
    });

    it('uses $or regex substring search when search is provided', async () => {
      const query: QueryLearningsDto = { search: 'button color' };
      const exec = jest.fn().mockResolvedValue([]);
      learningModel.find.mockReturnValue({
        sort: jest
          .fn()
          .mockReturnValue({ lean: jest.fn().mockReturnValue({ exec }) }),
      });

      await service.findAll(query);

      expect(learningModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: expect.arrayContaining([
            expect.objectContaining({ experimentName: expect.any(RegExp) }),
            expect.objectContaining({ hypothesis: expect.any(RegExp) }),
            expect.objectContaining({ notes: expect.any(RegExp) }),
            expect.objectContaining({ 'context.tags': expect.any(RegExp) }),
          ]),
        }),
      );
    });
  });

  describe('findSimilar', () => {
    it('returns empty array when learning not found for experiment', async () => {
      learningModel.findOne.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });

      const result = await service.findSimilar(expId.toString(), 5);
      expect(result).toEqual([]);
      expect(
        guardrailsService.getTriggerCountForExperiment,
      ).not.toHaveBeenCalled();
    });

    it('returns similar learnings excluding current, with score and hadGuardrailTriggers', async () => {
      const otherId = new Types.ObjectId();
      const learning = {
        experimentId: expId,
        context: { flagKey: 'test_flag', tags: ['ui'] },
        primaryMetricKey: 'ctr',
        result: 'rollout_winner',
      };
      const other = {
        experimentId: otherId,
        experimentName: 'Other',
        context: { flagKey: 'test_flag', tags: ['ui', 'other'] },
        primaryMetricKey: 'ctr',
        result: 'rollout_winner',
        links: { reportUrl: 'https://r' },
      };
      learningModel.findOne.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(learning) }),
      });
      learningModel.find.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue([other]) }),
      });
      guardrailsService.getTriggerCountForExperiment.mockResolvedValue(1);

      const result = await service.findSimilar(expId.toString(), 5);

      expect(result).toHaveLength(1);
      expect(result[0].experimentId).toBe(otherId.toString());
      expect(result[0].experimentName).toBe('Other');
      expect(result[0].flagKey).toBe('test_flag');
      expect(result[0].hadGuardrailTriggers).toBe(true);
      expect(result[0].reportUrl).toBe('https://r');
      expect(result[0].score).toBeGreaterThan(0);
      expect(
        guardrailsService.getTriggerCountForExperiment,
      ).toHaveBeenCalledWith(otherId.toString());
    });
  });

  describe('ensureLearningFilledForComplete', () => {
    it('does not throw when DTO has hypothesis', async () => {
      await expect(
        service.ensureLearningFilledForComplete(expId.toString(), {
          hypothesis: 'We test X',
        }),
      ).resolves.toBeUndefined();
      expect(learningModel.findOne).not.toHaveBeenCalled();
    });

    it('does not throw when DTO has notes', async () => {
      await expect(
        service.ensureLearningFilledForComplete(expId.toString(), {
          notes: 'Done',
        }),
      ).resolves.toBeUndefined();
      expect(learningModel.findOne).not.toHaveBeenCalled();
    });

    it('does not throw when experiment has hypothesis', async () => {
      await expect(
        service.ensureLearningFilledForComplete(expId.toString(), undefined, {
          hypothesis: 'Set at create',
        }),
      ).resolves.toBeUndefined();
      expect(learningModel.findOne).not.toHaveBeenCalled();
    });

    it('throws when no learning exists', async () => {
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.ensureLearningFilledForComplete(expId.toString()),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.ensureLearningFilledForComplete(expId.toString()),
      ).rejects.toThrow(/Заполните learning/);
    });

    it('throws when learning exists but hypothesis and notes are empty', async () => {
      learningModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ hypothesis: '', notes: '' }),
      });

      await expect(
        service.ensureLearningFilledForComplete(expId.toString()),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not throw when existing learning has hypothesis', async () => {
      learningModel.findOne.mockReturnValue({
        exec: jest
          .fn()
          .mockResolvedValue({ hypothesis: 'We tested X', notes: '' }),
      });

      await expect(
        service.ensureLearningFilledForComplete(expId.toString()),
      ).resolves.toBeUndefined();
    });
  });
});
