import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { SubjectProtectionService } from './subject-protection.service';
import { SubjectCooldown } from './schemas/subject-cooldown.schema';
import { Decision } from './schemas/decision.schema';
import type { ExperimentDocument } from '../experiments/schemas/experiment.schema';

const expId = new Types.ObjectId();

describe('SubjectProtectionService', () => {
  let service: SubjectProtectionService;
  let cooldownModel: {
    findOne: jest.Mock;
    updateOne: jest.Mock;
    create: jest.Mock;
  };
  let decisionModel: { find: jest.Mock; findOne: jest.Mock };

  beforeEach(async () => {
    cooldownModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
      updateOne: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({
        subjectId: 'sub-1',
        enrollmentCount: 0,
        windowStartedAt: new Date(),
        cooldownUntil: null,
        lastEnrollmentAt: null,
        save: jest.fn().mockResolvedValue(true),
      }),
    };
    decisionModel = {
      find: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubjectProtectionService,
        {
          provide: getModelToken(SubjectCooldown.name),
          useValue: cooldownModel,
        },
        { provide: getModelToken(Decision.name), useValue: decisionModel },
      ],
    }).compile();

    service = module.get<SubjectProtectionService>(SubjectProtectionService);
  });

  describe('isOnCooldown', () => {
    it('returns false when no record', async () => {
      cooldownModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await service.isOnCooldown('sub-1');

      expect(result).toBe(false);
    });

    it('returns false when cooldownUntil is null', async () => {
      cooldownModel.findOne.mockReturnValue({
        exec: jest
          .fn()
          .mockResolvedValue({ subjectId: 'sub-1', cooldownUntil: null }),
      });

      const result = await service.isOnCooldown('sub-1');

      expect(result).toBe(false);
    });

    it('returns true when cooldownUntil is in the future', async () => {
      const future = new Date(Date.now() + 60000);
      cooldownModel.findOne.mockReturnValue({
        exec: jest
          .fn()
          .mockResolvedValue({ subjectId: 'sub-1', cooldownUntil: future }),
      });

      const result = await service.isOnCooldown('sub-1');

      expect(result).toBe(true);
    });

    it('returns false and clears cooldown when cooldownUntil expired', async () => {
      const past = new Date(Date.now() - 60000);
      cooldownModel.findOne.mockReturnValue({
        exec: jest
          .fn()
          .mockResolvedValue({ subjectId: 'sub-1', cooldownUntil: past }),
      });

      const result = await service.isOnCooldown('sub-1');

      expect(result).toBe(false);
      expect(cooldownModel.updateOne).toHaveBeenCalledWith(
        { subjectId: 'sub-1' },
        { $set: { cooldownUntil: null } },
      );
    });
  });

  describe('countActiveEnrollments', () => {
    it('returns 0 when no decisions', async () => {
      decisionModel.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      });

      const result = await service.countActiveEnrollments('sub-1');

      expect(result).toBe(0);
    });

    it('returns count of decisions with non-null experimentId after populate', async () => {
      const decisions = [
        { subjectId: 'sub-1', experimentId: { _id: expId, status: 'running' } },
        { subjectId: 'sub-1', experimentId: null },
      ];
      decisionModel.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(decisions),
        }),
      });

      const result = await service.countActiveEnrollments('sub-1');

      expect(result).toBe(1);
    });
  });

  describe('getAvailableSlots', () => {
    it('returns maxConcurrent when no enrollments', async () => {
      decisionModel.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      });

      const result = await service.getAvailableSlots('sub-1', 3);

      expect(result).toBe(3);
    });

    it('returns max(0, maxConcurrent - enrollments)', async () => {
      const decisions = [
        { subjectId: 'sub-1', experimentId: { _id: expId } },
        { subjectId: 'sub-1', experimentId: { _id: new Types.ObjectId() } },
      ];
      decisionModel.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(decisions),
        }),
      });

      const result = await service.getAvailableSlots('sub-1', 2);

      expect(result).toBe(0);
    });
  });

  describe('selectTopExperiments', () => {
    it('returns empty array when applicable is empty', () => {
      const result = service.selectTopExperiments([], 2, 'sub-1');

      expect(result).toEqual([]);
    });

    it('returns top N by priority', () => {
      const experiments: Pick<ExperimentDocument, '_id' | 'priority'>[] = [
        { _id: new Types.ObjectId(), priority: 5 },
        { _id: new Types.ObjectId(), priority: 10 },
        { _id: new Types.ObjectId(), priority: 3 },
      ];

      const result = service.selectTopExperiments(
        experiments as ExperimentDocument[],
        2,
        'sub-1',
      );

      expect(result).toHaveLength(2);
      expect(result[0].priority).toBe(10);
      expect(result[1].priority).toBe(5);
    });
  });

  describe('isAlreadyEnrolled', () => {
    it('returns false when no decision', async () => {
      decisionModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await service.isAlreadyEnrolled('sub-1', expId.toString());

      expect(result).toBe(false);
    });

    it('returns true when decision exists', async () => {
      decisionModel.findOne.mockReturnValue({
        exec: jest
          .fn()
          .mockResolvedValue({ subjectId: 'sub-1', experimentId: expId }),
      });

      const result = await service.isAlreadyEnrolled('sub-1', expId.toString());

      expect(result).toBe(true);
    });
  });

  describe('recordEnrollment', () => {
    it('creates new cooldown record and increments count', async () => {
      const record = {
        subjectId: 'sub-1',
        enrollmentCount: 0,
        windowStartedAt: new Date(),
        cooldownUntil: null,
        lastEnrollmentAt: null,
        save: jest.fn().mockResolvedValue(true),
      };
      cooldownModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      cooldownModel.create.mockResolvedValue(record);

      await service.recordEnrollment('sub-1', expId.toString(), {
        cooldownWindowDays: 7,
        cooldownTrigger: 3,
        cooldownDurationDays: 1,
        maxExperimentsPerSubject: 5,
      });

      expect(cooldownModel.create).toHaveBeenCalled();
      expect(record.enrollmentCount).toBe(1);
      expect(record.save).toHaveBeenCalled();
    });

    it('sets cooldownUntil when enrollment count reaches trigger', async () => {
      const record = {
        subjectId: 'sub-1',
        enrollmentCount: 2,
        windowStartedAt: new Date(Date.now() - 1000),
        cooldownUntil: null,
        lastEnrollmentAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };
      cooldownModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(record),
      });

      await service.recordEnrollment('sub-1', expId.toString(), {
        cooldownWindowDays: 7,
        cooldownTrigger: 3,
        cooldownDurationDays: 1,
        maxExperimentsPerSubject: 5,
      });

      expect(record.enrollmentCount).toBe(0);
      expect(record.cooldownUntil).toBeInstanceOf(Date);
      expect(record.save).toHaveBeenCalled();
    });
  });
});
