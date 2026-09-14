import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ExperimentsService } from '../experiments/experiments.service';

const mockReport = {
  experimentId: 'exp-001',
  period: { from: new Date('2025-01-01'), to: new Date('2025-01-31') },
  variants: [
    {
      variantId: 'var-1',
      variantName: 'control',
      isControl: true,
      metrics: { impressions: 100, clicks: 10 },
    },
    {
      variantId: 'var-2',
      variantName: 'treatment',
      isControl: false,
      metrics: { impressions: 100, clicks: 15 },
    },
  ],
  dataQuality: {
    totalEvents: 50,
    attributedEvents: 45,
    unattributedEvents: 5,
    attributionRate: 0.9,
    trafficBalance: [],
  },
};

describe('ReportsController', () => {
  let controller: ReportsController;
  let reportsService: { generateReport: jest.Mock; reportToCsv: jest.Mock };

  beforeEach(async () => {
    reportsService = {
      generateReport: jest.fn(),
      reportToCsv: jest
        .fn()
        .mockReturnValue('variant_id,variant_name\nvar-1,control'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        { provide: ReportsService, useValue: reportsService },
        {
          provide: ExperimentsService,
          useValue: { findById: jest.fn() },
        },
      ],
    }).compile();

    controller = module.get<ReportsController>(ReportsController);
  });

  describe('getReport — valid request', () => {
    it('returns report with variants and metrics for a valid period', async () => {
      reportsService.generateReport.mockResolvedValue(mockReport);

      const result = await controller.getReport(
        'exp-001',
        '2025-01-01',
        '2025-01-31',
      );

      expect(result.experimentId).toBe('exp-001');
      expect(result.variants).toHaveLength(2);
      expect(result.variants[0]).toHaveProperty('metrics');
      expect(reportsService.generateReport).toHaveBeenCalledWith(
        'exp-001',
        expect.any(Date),
        expect.any(Date),
        undefined,
      );
    });
  });

  describe('getReport — negative: missing from/to', () => {
    it('throws BadRequestException when "from" is missing', async () => {
      await expect(
        controller.getReport('exp-001', undefined, '2025-01-31'),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when "to" is missing', async () => {
      await expect(
        controller.getReport('exp-001', '2025-01-01', undefined),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when both from and to are missing', async () => {
      await expect(
        controller.getReport('exp-001', undefined, undefined),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getReport — negative: invalid date format', () => {
    it('throws BadRequestException on malformed date', async () => {
      await expect(
        controller.getReport('exp-001', 'not-a-date', '2025-01-31'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getReport — negative: from > to', () => {
    it('throws BadRequestException when from is after to', async () => {
      await expect(
        controller.getReport('exp-001', '2025-02-01', '2025-01-01'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getReport — negative: experiment not found', () => {
    it('throws NotFoundException when service throws for unknown experiment', async () => {
      reportsService.generateReport.mockRejectedValue(
        new NotFoundException('Experiment or variants not found'),
      );

      await expect(
        controller.getReport('nonexistent', '2025-01-01', '2025-01-31'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
