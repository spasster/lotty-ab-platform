import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DataQualityService } from './data-quality.service';
import { Experiment } from '../experiments/schemas/experiment.schema';
import { ExperimentVariant } from '../experiments/schemas/experiment-variant.schema';
import { Decision } from '../decisions/schemas/decision.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { EventsService } from '../events/events.service';
import { NotificationTriggers } from '../notifications/notification-triggers';
import { ATTRIBUTION_TOTAL } from '../prometheus/metrics.providers';
import { Types } from 'mongoose';

const promToken = (name: string) => `PROM_METRIC_${name.toUpperCase()}`;

describe('DataQualityService', () => {
  let service: DataQualityService;
  let experimentModel: { find: jest.Mock };
  let decisionModel: {
    find: jest.Mock;
    aggregate: jest.Mock;
    countDocuments: jest.Mock;
  };
  let variantModel: { find: jest.Mock };
  let notificationsService: { send: jest.Mock };
  let clickhouse: {
    countEventsByDecisionIds: jest.Mock;
    countUnattributedEvents: jest.Mock;
  };
  let eventsService: { getExposureRequiringTypes: jest.Mock };

  const experimentId = new Types.ObjectId();
  const ownerId = new Types.ObjectId();
  const variantIdA = new Types.ObjectId();
  const variantIdB = new Types.ObjectId();

  const runningExperiment: Pick<
    Experiment,
    '_id' | 'name' | 'status' | 'ownerId' | 'startedAt'
  > = {
    _id: experimentId,
    name: 'Test Experiment',
    status: 'running',
    ownerId,
    startedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
  };

  beforeEach(async () => {
    experimentModel = { find: jest.fn().mockResolvedValue([]) };
    decisionModel = {
      find: jest.fn().mockResolvedValue([]),
      aggregate: jest.fn().mockResolvedValue([]),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    variantModel = { find: jest.fn().mockResolvedValue([]) };
    notificationsService = { send: jest.fn().mockResolvedValue(undefined) };
    clickhouse = {
      countEventsByDecisionIds: jest
        .fn()
        .mockResolvedValue({ total: 0, byType: {} }),
      countUnattributedEvents: jest.fn().mockResolvedValue(0),
    };
    eventsService = {
      getExposureRequiringTypes: jest
        .fn()
        .mockResolvedValue(new Set(['click'])),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DataQualityService,
        { provide: getModelToken(Experiment.name), useValue: experimentModel },
        {
          provide: getModelToken(ExperimentVariant.name),
          useValue: variantModel,
        },
        { provide: getModelToken(Decision.name), useValue: decisionModel },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: ClickHouseService, useValue: clickhouse },
        { provide: EventsService, useValue: eventsService },
        { provide: promToken(ATTRIBUTION_TOTAL), useValue: { inc: jest.fn() } },
      ],
    }).compile();

    service = module.get<DataQualityService>(DataQualityService);
  });

  describe('checkDataQuality', () => {
    it('does not call notifications when no running experiments', async () => {
      experimentModel.find.mockResolvedValue([]);

      await service.checkDataQuality();

      expect(notificationsService.send).not.toHaveBeenCalled();
    });

    it('sends HIGH_REJECTION_RATE when unattributed/total > 0.1', async () => {
      experimentModel.find.mockResolvedValue([runningExperiment]);
      decisionModel.find.mockResolvedValue([
        { decisionId: 'dec-1', experimentId, createdAt: new Date() },
      ]);
      clickhouse.countEventsByDecisionIds.mockResolvedValue({
        total: 100,
        byType: { impression: 50, click: 50 },
      });
      clickhouse.countUnattributedEvents.mockResolvedValue(15);

      await service.checkDataQuality();

      const expectedPayload: {
        type: string;
        severity: string;
        title: string;
        data: unknown;
      } = {
        type: NotificationTriggers.HIGH_REJECTION_RATE,
        severity: 'warning',
        title: 'High Event Rejection Rate',
        data: expect.objectContaining({
          experimentId: experimentId.toString(),
          rejectionRate: 0.15,
        }),
      };
      expect(notificationsService.send).toHaveBeenCalledWith(
        expect.objectContaining(expectedPayload),
      );
    });

    it('does not send rejection notification when rate <= 0.1', async () => {
      experimentModel.find.mockResolvedValue([runningExperiment]);
      const decisions: Array<{
        decisionId: string;
        experimentId: typeof experimentId;
        createdAt: Date;
      }> = [{ decisionId: 'dec-1', experimentId, createdAt: new Date() }];
      decisionModel.find.mockResolvedValue(decisions);
      clickhouse.countEventsByDecisionIds.mockResolvedValue({
        total: 100,
        byType: {},
      });
      clickhouse.countUnattributedEvents.mockResolvedValue(5);

      await service.checkDataQuality();

      const rejectionCalls = notificationsService.send.mock.calls.filter(
        (c: Parameters<NotificationsService['send']>) =>
          (c[0] as { type?: string } | undefined)?.type ===
          NotificationTriggers.HIGH_REJECTION_RATE,
      );
      expect(rejectionCalls).toHaveLength(0);
    });

    it('sends TRAFFIC_IMBALANCE when variant deviation > 5%', async () => {
      experimentModel.find.mockResolvedValue([runningExperiment]);
      decisionModel.aggregate.mockResolvedValue([
        { _id: variantIdA, count: 80 },
        { _id: variantIdB, count: 20 },
      ]);
      variantModel.find.mockResolvedValue([
        { _id: variantIdA, weight: 50 },
        { _id: variantIdB, weight: 50 },
      ]);

      await service.checkDataQuality();

      expect(notificationsService.send).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationTriggers.TRAFFIC_IMBALANCE,
          severity: 'warning',
          title: 'Traffic Imbalance Detected',
        }),
      );
    });

    it('sends INSUFFICIENT_DATA when decisions < 1000 and 7+ days running', async () => {
      experimentModel.find.mockResolvedValue([runningExperiment]);
      decisionModel.find.mockResolvedValue([]);
      decisionModel.aggregate.mockResolvedValue([]);
      decisionModel.countDocuments.mockResolvedValue(500);

      await service.checkDataQuality();

      const expectedData = {
        experimentId: experimentId.toString(),
        decisions: 500,
        minSamples: 1000,
      };
      const expectedPayload: {
        type: string;
        severity: string;
        title: string;
        data: unknown;
      } = {
        type: NotificationTriggers.INSUFFICIENT_DATA,
        severity: 'warning',
        title: 'Insufficient Data',
        data: expect.objectContaining(expectedData),
      };
      expect(notificationsService.send).toHaveBeenCalledWith(
        expect.objectContaining(expectedPayload),
      );
    });
  });
});
