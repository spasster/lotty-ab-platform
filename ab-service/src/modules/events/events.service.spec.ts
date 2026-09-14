import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { EventsService, BatchResult } from './events.service';
import { EventType } from './schemas/event-type.schema';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import {
  EVENTS_TOTAL,
  EVENT_BATCH_DURATION,
} from '../prometheus/metrics.providers';

const promToken = (name: string) => `PROM_METRIC_${name.toUpperCase()}`;

const activeEventType = (overrides = {}) => ({
  key: 'impression',
  name: 'Impression',
  status: 'active',
  requiredFields: [] as string[],
  requiresExposure: false,
  ...overrides,
});

const mockCounter = { inc: jest.fn() };
const mockHistogram = { startTimer: jest.fn(() => jest.fn()) };

describe('EventsService', () => {
  let service: EventsService;
  let eventTypeModel: { findOne: jest.Mock; find: jest.Mock };
  let clickhouse: {
    findEventIds: jest.Mock;
    insertEvents: jest.Mock;
    queryEventsByDecisionId: jest.Mock;
  };

  beforeEach(async () => {
    eventTypeModel = {
      findOne: jest.fn(),
      find: jest.fn(),
    };
    clickhouse = {
      findEventIds: jest.fn().mockResolvedValue(new Set()),
      insertEvents: jest.fn().mockResolvedValue(undefined),
      queryEventsByDecisionId: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: getModelToken(EventType.name), useValue: eventTypeModel },
        { provide: ClickHouseService, useValue: clickhouse },
        { provide: promToken(EVENTS_TOTAL), useValue: mockCounter },
        { provide: promToken(EVENT_BATCH_DURATION), useValue: mockHistogram },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  describe('createBatch — valid events', () => {
    it('accepts valid events and returns accepted count', async () => {
      eventTypeModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(activeEventType()),
      });

      const result: BatchResult = await service.createBatch([
        {
          eventId: 'evt-1',
          decisionId: 'dec-1',
          eventType: 'impression',
          timestamp: '2025-01-15T10:00:00Z',
        },
      ]);

      expect(result.accepted).toBe(1);
      expect(result.rejected).toBe(0);
      expect(result.duplicates).toBe(0);
      expect(clickhouse.insertEvents).toHaveBeenCalledTimes(1);
    });

    it('accepts multiple events in a single batch', async () => {
      eventTypeModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(activeEventType()),
      });

      const result = await service.createBatch([
        {
          eventId: 'evt-1',
          decisionId: 'dec-1',
          eventType: 'impression',
          timestamp: '2025-01-15T10:00:00Z',
        },
        {
          eventId: 'evt-2',
          decisionId: 'dec-1',
          eventType: 'impression',
          timestamp: '2025-01-15T10:00:01Z',
        },
      ]);

      expect(result.accepted).toBe(2);
    });
  });

  describe('createBatch — deduplication', () => {
    it('detects duplicate events by eventId', async () => {
      clickhouse.findEventIds.mockResolvedValue(new Set(['evt-dup']));
      eventTypeModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(activeEventType()),
      });

      const result = await service.createBatch([
        {
          eventId: 'evt-dup',
          decisionId: 'dec-1',
          eventType: 'impression',
          timestamp: '2025-01-15T10:00:00Z',
        },
        {
          eventId: 'evt-new',
          decisionId: 'dec-1',
          eventType: 'impression',
          timestamp: '2025-01-15T10:00:01Z',
        },
      ]);

      expect(result.duplicates).toBe(1);
      expect(result.accepted).toBe(1);
    });
  });

  describe('createBatch — negative: unknown event type', () => {
    it('rejects events with unknown eventType', async () => {
      eventTypeModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await service.createBatch([
        {
          eventId: 'evt-bad',
          decisionId: 'dec-1',
          eventType: 'fantasy_event',
          timestamp: '2025-01-15T10:00:00Z',
        },
      ]);

      expect(result.rejected).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].reason).toContain('Unknown event type');
      expect(clickhouse.insertEvents).not.toHaveBeenCalled();
    });
  });

  describe('createBatch — negative: missing required fields', () => {
    it('rejects events missing required properties', async () => {
      eventTypeModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(
          activeEventType({
            key: 'purchase',
            requiredFields: ['amount', 'currency'],
            requiresExposure: true,
          }),
        ),
      });

      const result = await service.createBatch([
        {
          eventId: 'evt-incomplete',
          decisionId: 'dec-1',
          eventType: 'purchase',
          timestamp: '2025-01-15T10:00:00Z',
          properties: { amount: 100 },
        },
      ]);

      expect(result.rejected).toBe(1);
      expect(result.errors[0].reason).toContain('currency');
    });
  });

  describe('createBatch — negative: ClickHouse failure', () => {
    it('marks all events as rejected when ClickHouse insert fails', async () => {
      eventTypeModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(activeEventType()),
      });
      clickhouse.insertEvents.mockRejectedValue(
        new Error('ClickHouse unavailable'),
      );

      const result = await service.createBatch([
        {
          eventId: 'evt-1',
          decisionId: 'dec-1',
          eventType: 'impression',
          timestamp: '2025-01-15T10:00:00Z',
        },
      ]);

      expect(result.accepted).toBe(0);
      expect(result.rejected).toBe(1);
      expect(result.errors[0].reason).toContain('ClickHouse');
    });
  });
});
