import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ReportsService } from './reports.service';
import { Decision } from '../decisions/schemas/decision.schema';
import { ExperimentVariant } from '../experiments/schemas/experiment-variant.schema';
import { ExperimentMetric } from '../experiments/schemas/experiment-metric.schema';
import { MetricsService } from '../metrics/metrics.service';
import { EventsService } from '../events/events.service';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import type { EventRow } from '../clickhouse/event-row.interface';
import type { MetricDocument } from '../metrics/schemas/metric.schema';

const expId = new Types.ObjectId();
const varControlId = new Types.ObjectId();
const varTreatmentId = new Types.ObjectId();

const mockVariants = [
  {
    _id: varControlId,
    name: 'control',
    isControl: true,
    experimentId: expId,
  },
  {
    _id: varTreatmentId,
    name: 'treatment',
    isControl: false,
    experimentId: expId,
  },
];

const mockDecisions = [
  {
    decisionId: 'dec-1',
    variantId: varControlId,
    experimentId: expId,
    source: 'experiment',
    createdAt: new Date(),
  },
  {
    decisionId: 'dec-2',
    variantId: varTreatmentId,
    experimentId: expId,
    source: 'experiment',
    createdAt: new Date(),
  },
];

const mockEventRows: EventRow[] = [
  {
    event_id: 'ev-1',
    decision_id: 'dec-1',
    event_type: 'impression',
    timestamp: new Date('2025-01-15T10:00:00Z'),
    properties: {},
  },
  {
    event_id: 'ev-2',
    decision_id: 'dec-1',
    event_type: 'click',
    timestamp: new Date('2025-01-15T10:01:00Z'),
    properties: {},
  },
  {
    event_id: 'ev-3',
    decision_id: 'dec-2',
    event_type: 'impression',
    timestamp: new Date('2025-01-15T10:00:00Z'),
    properties: {},
  },
  {
    event_id: 'ev-4',
    decision_id: 'dec-2',
    event_type: 'click',
    timestamp: new Date('2025-01-15T10:01:00Z'),
    properties: {},
  },
];

const mockCoreMetric: MetricDocument = {
  key: 'clicks',
  name: 'Clicks',
  aggregation: 'count',
  numeratorEvent: 'click',
  denominatorEvent: undefined,
  eventFilter: undefined,
  calculationConfig: undefined,
} as MetricDocument;

describe('ReportsService', () => {
  let service: ReportsService;
  let variantModel: { find: jest.Mock };
  let decisionModel: { find: jest.Mock };
  let experimentMetricModel: { find: jest.Mock };
  let metricsService: { getCoreMetrics: jest.Mock; findByKey: jest.Mock };
  let eventsService: { getExposureRequiringTypes: jest.Mock };
  let clickhouse: { queryEvents: jest.Mock };

  beforeEach(async () => {
    variantModel = {
      find: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([...mockVariants]),
      }),
    };
    decisionModel = {
      find: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([...mockDecisions]),
      }),
    };
    experimentMetricModel = {
      find: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
    };
    metricsService = {
      getCoreMetrics: jest.fn().mockResolvedValue([mockCoreMetric]),
      findByKey: jest.fn(),
    };
    eventsService = {
      getExposureRequiringTypes: jest
        .fn()
        .mockResolvedValue(new Set<string>(['click'])),
    };
    clickhouse = {
      queryEvents: jest.fn().mockResolvedValue([...mockEventRows]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: getModelToken(Decision.name), useValue: decisionModel },
        {
          provide: getModelToken(ExperimentVariant.name),
          useValue: variantModel,
        },
        {
          provide: getModelToken(ExperimentMetric.name),
          useValue: experimentMetricModel,
        },
        { provide: MetricsService, useValue: metricsService },
        { provide: EventsService, useValue: eventsService },
        { provide: ClickHouseService, useValue: clickhouse },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  describe('generateReport', () => {
    it('throws NotFoundException when experiment has no variants', async () => {
      variantModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });

      await expect(
        service.generateReport(
          expId.toString(),
          new Date('2025-01-01'),
          new Date('2025-01-31'),
        ),
      ).rejects.toThrow(NotFoundException);

      expect(variantModel.find).toHaveBeenCalledWith({ experimentId: expId });
    });

    it('returns report with experimentId, period and variants', async () => {
      const from = new Date('2025-01-01');
      const to = new Date('2025-01-31');

      const result = await service.generateReport(expId.toString(), from, to);

      expect(result.experimentId).toBe(expId.toString());
      expect(result.period.from).toEqual(from);
      expect(result.period.to).toEqual(to);
      expect(result.variants).toHaveLength(2);
      expect(result.variants[0].variantName).toBe('control');
      expect(result.variants[1].variantName).toBe('treatment');
    });

    it('calls decisionModel with experimentId, source and date range', async () => {
      const from = new Date('2025-01-01');
      const to = new Date('2025-01-31');

      await service.generateReport(expId.toString(), from, to);

      expect(decisionModel.find).toHaveBeenCalledWith({
        experimentId: expId,
        source: 'experiment',
        createdAt: { $gte: from, $lt: to },
      });
    });

    it('calls clickhouse.queryEvents with decisionIds and date range', async () => {
      const from = new Date('2025-01-01');
      const to = new Date('2025-01-31');

      await service.generateReport(expId.toString(), from, to);

      expect(clickhouse.queryEvents).toHaveBeenCalledWith(
        ['dec-1', 'dec-2'],
        from,
        to,
      );
    });

    it('includes core metrics in variant rows', async () => {
      const result = await service.generateReport(
        expId.toString(),
        new Date('2025-01-01'),
        new Date('2025-01-31'),
      );

      expect(metricsService.getCoreMetrics).toHaveBeenCalled();
      expect(result.variants[0].metrics).toHaveProperty('clicks');
      expect(result.variants[1].metrics).toHaveProperty('clicks');
    });
  });

  describe('calculateMetric', () => {
    it('returns count aggregation', async () => {
      const metric = { ...mockCoreMetric, aggregation: 'count' as const };
      const events = mockEventRows.filter((e) => e.event_type === 'click');

      const value = await service.calculateMetric(metric, events);

      expect(value).toBe(events.length);
    });

    it('returns rate aggregation (numerator/denominator)', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'rate' as const,
        numeratorEvent: 'click',
        denominatorEvent: 'impression',
      } as MetricDocument;
      const events = mockEventRows;

      const value = await service.calculateMetric(metric, events);

      const clicks = events.filter((e) => e.event_type === 'click').length;
      const impressions = events.filter(
        (e) => e.event_type === 'impression',
      ).length;
      expect(value).toBe(impressions > 0 ? clicks / impressions : 0);
    });

    it('returns 0 for rate when denominator is zero', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'rate' as const,
        numeratorEvent: 'click',
        denominatorEvent: 'impression',
      } as MetricDocument;
      const events = mockEventRows.filter((e) => e.event_type === 'click');

      const value = await service.calculateMetric(metric, events);

      expect(value).toBe(0);
    });

    it('returns sum aggregation from properties', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'sum' as const,
        numeratorEvent: 'purchase',
        calculationConfig: { field: 'amount' },
      } as MetricDocument;
      const events: EventRow[] = [
        {
          event_id: 'e1',
          decision_id: 'd1',
          event_type: 'purchase',
          timestamp: new Date(),
          properties: { amount: 10 },
        },
        {
          event_id: 'e2',
          decision_id: 'd1',
          event_type: 'purchase',
          timestamp: new Date(),
          properties: { amount: 20 },
        },
      ];

      const value = await service.calculateMetric(metric, events);

      expect(value).toBe(30);
    });

    it('returns avg aggregation', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'avg' as const,
        numeratorEvent: 'purchase',
        calculationConfig: { field: 'value' },
      } as MetricDocument;
      const events: EventRow[] = [
        {
          event_id: 'e1',
          decision_id: 'd1',
          event_type: 'purchase',
          timestamp: new Date(),
          properties: { value: 10 },
        },
        {
          event_id: 'e2',
          decision_id: 'd1',
          event_type: 'purchase',
          timestamp: new Date(),
          properties: { value: 20 },
        },
      ];

      const value = await service.calculateMetric(metric, events);

      expect(value).toBe(15);
    });

    it('returns 0 for avg when no events', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'avg' as const,
        numeratorEvent: 'purchase',
      } as MetricDocument;

      const value = await service.calculateMetric(metric, []);

      expect(value).toBe(0);
    });

    it('returns percentile aggregation', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'percentile' as const,
        numeratorEvent: 'latency',
        calculationConfig: { field: 'properties.duration', percentile: 95 },
      } as MetricDocument;
      const events: EventRow[] = [50, 60, 70, 80, 90, 100].map((d, i) => ({
        event_id: `e${i}`,
        decision_id: 'd1',
        event_type: 'latency',
        timestamp: new Date(),
        properties: { duration: d },
      }));

      const value = await service.calculateMetric(metric, events);

      expect(value).toBeGreaterThanOrEqual(80);
      expect(value).toBeLessThanOrEqual(100);
    });

    it('returns 0 for unknown aggregation', async () => {
      const metric = {
        ...mockCoreMetric,
        aggregation: 'custom',
      } as MetricDocument;

      const value = await service.calculateMetric(metric, mockEventRows);

      expect(value).toBe(0);
    });
  });

  describe('reportToCsv', () => {
    const minimalReport = {
      experimentId: 'exp-001',
      period: { from: new Date('2025-01-01'), to: new Date('2025-01-31') },
      variants: [
        {
          variantId: 'var-1',
          variantName: 'control',
          isControl: true,
          metrics: { impressions: 100, clicks: 10 },
        },
      ],
      dataQuality: {
        totalEvents: 10,
        attributedEvents: 10,
        unattributedEvents: 0,
        attributionRate: 1,
        trafficBalance: [],
      },
    };

    it('with meta prepends header block (experiment, hypothesis, period)', () => {
      const meta = {
        experimentName: 'Test Experiment',
        hypothesis: 'Green button converts better',
        period: { from: new Date('2025-01-01'), to: new Date('2025-01-31') },
      };
      const csv = service.reportToCsv(minimalReport, meta);
      expect(csv).toContain('Experiment');
      expect(csv).toContain('Test Experiment');
      expect(csv).toContain('Hypothesis');
      expect(csv).toContain('Green button converts better');
      expect(csv).toContain('Period');
      expect(csv).toContain('2025-01-01 – 2025-01-31');
      expect(csv).toContain('Variant');
      expect(csv).toContain('Control');
      expect(csv).toContain('control');
      expect(csv).toContain('Yes');
    });

    it('without meta returns only table', () => {
      const csv = service.reportToCsv(minimalReport);
      expect(csv).toContain('Variant');
      expect(csv).toContain('Control');
      expect(csv).toContain('control');
      expect(csv).toContain('Yes');
    });
  });
});
