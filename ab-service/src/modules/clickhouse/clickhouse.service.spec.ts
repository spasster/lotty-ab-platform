import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ClickHouseService } from './clickhouse.service';

const mockClient = {
  command: jest.fn().mockResolvedValue(undefined),
  ping: jest.fn().mockResolvedValue({ success: true }),
  insert: jest.fn().mockResolvedValue(undefined),
  query: jest.fn().mockResolvedValue({
    json: jest.fn().mockResolvedValue([]),
  }),
};

jest.mock('@clickhouse/client', () => ({
  createClient: jest.fn(() => mockClient),
}));

describe('ClickHouseService', () => {
  let service: ClickHouseService;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockClient.ping.mockResolvedValue({ success: true });
    mockClient.query.mockResolvedValue({
      json: jest.fn().mockResolvedValue([]),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClickHouseService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'clickhouse.url' ? 'http://localhost:8123' : undefined,
            ),
          },
        },
      ],
    }).compile();

    service = module.get<ClickHouseService>(ClickHouseService);
    await service.onModuleInit();
  });

  describe('ping', () => {
    it('returns true when client ping succeeds', async () => {
      mockClient.ping.mockResolvedValue({ success: true });

      const result = await service.ping();

      expect(result).toBe(true);
      expect(mockClient.ping).toHaveBeenCalled();
    });

    it('returns false when client ping throws', async () => {
      mockClient.ping.mockRejectedValue(new Error('Connection refused'));

      const result = await service.ping();

      expect(result).toBe(false);
    });
  });

  describe('insertEvents', () => {
    it('does nothing when rows array is empty', async () => {
      await service.insertEvents([]);

      expect(mockClient.insert).not.toHaveBeenCalled();
    });

    it('calls client insert with table and values when rows provided', async () => {
      const rows = [
        {
          event_id: 'ev-1',
          decision_id: 'dec-1',
          event_type: 'impression',
          timestamp: '2025-01-15T10:00:00.000Z',
          properties: '{}',
        },
      ];

      await service.insertEvents(rows);

      // Service converts ISO timestamp to ClickHouse format (T→space, Z→removed)
      expect(mockClient.insert).toHaveBeenCalledWith({
        table: 'ab_events.events',
        values: [
          {
            event_id: 'ev-1',
            decision_id: 'dec-1',
            event_type: 'impression',
            timestamp: '2025-01-15 10:00:00.000',
            properties: '{}',
          },
        ],
        format: 'JSONEachRow',
      });
    });
  });

  describe('findEventIds', () => {
    it('returns empty set when eventIds is empty', async () => {
      const result = await service.findEventIds([]);

      expect(result).toEqual(new Set());
      expect(mockClient.query).not.toHaveBeenCalled();
    });

    it('returns set of event_id from query result', async () => {
      mockClient.query.mockResolvedValue({
        json: jest
          .fn()
          .mockResolvedValue([{ event_id: 'ev-1' }, { event_id: 'ev-2' }]),
      });

      const result = await service.findEventIds(['ev-1', 'ev-2']);

      expect(result).toEqual(new Set(['ev-1', 'ev-2']));
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.objectContaining({
          format: 'JSONEachRow',
        }),
      );
    });
  });

  describe('queryEvents', () => {
    it('returns empty array when decisionIds is empty', async () => {
      const result = await service.queryEvents(
        [],
        new Date('2025-01-01'),
        new Date('2025-01-31'),
      );

      expect(result).toEqual([]);
      expect(mockClient.query).not.toHaveBeenCalled();
    });

    it('returns EventRow array with parsed properties', async () => {
      mockClient.query.mockResolvedValue({
        json: jest.fn().mockResolvedValue([
          {
            event_id: 'ev-1',
            decision_id: 'dec-1',
            event_type: 'impression',
            timestamp: '2025-01-15T10:00:00.000Z',
            properties: '{"screen":"home"}',
          },
        ]),
      });

      const result = await service.queryEvents(
        ['dec-1'],
        new Date('2025-01-01'),
        new Date('2025-01-31'),
      );

      expect(result).toHaveLength(1);
      expect(result[0].event_id).toBe('ev-1');
      expect(result[0].decision_id).toBe('dec-1');
      expect(result[0].event_type).toBe('impression');
      expect(result[0].timestamp).toEqual(new Date('2025-01-15T10:00:00.000Z'));
      expect(result[0].properties).toEqual({ screen: 'home' });
    });
  });

  describe('countEventsByDecisionIds', () => {
    it('returns zero total when decisionIds is empty', async () => {
      const result = await service.countEventsByDecisionIds([]);

      expect(result).toEqual({ total: 0, byType: {} });
      expect(mockClient.query).not.toHaveBeenCalled();
    });

    it('returns total and byType from query result', async () => {
      mockClient.query.mockResolvedValue({
        json: jest.fn().mockResolvedValue([
          { event_type: 'impression', cnt: '100' },
          { event_type: 'click', cnt: '20' },
        ]),
      });

      const result = await service.countEventsByDecisionIds(['dec-1']);

      expect(result.total).toBe(120);
      expect(result.byType).toEqual({ impression: 100, click: 20 });
    });
  });

  describe('countUnattributedEvents', () => {
    it('returns 0 when decisionIds is empty', async () => {
      const result = await service.countUnattributedEvents([], ['click']);

      expect(result).toBe(0);
      expect(mockClient.query).not.toHaveBeenCalled();
    });

    it('returns 0 when exposureRequiringTypes is empty', async () => {
      const result = await service.countUnattributedEvents(['dec-1'], []);

      expect(result).toBe(0);
      expect(mockClient.query).not.toHaveBeenCalled();
    });

    it('returns count from query result', async () => {
      mockClient.query.mockResolvedValue({
        json: jest.fn().mockResolvedValue([{ cnt: '5' }]),
      });

      const result = await service.countUnattributedEvents(
        ['dec-1'],
        ['click'],
      );

      expect(result).toBe(5);
    });
  });
});
