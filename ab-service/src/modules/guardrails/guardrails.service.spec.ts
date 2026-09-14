import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { GuardrailsService } from './guardrails.service';
import { Experiment } from '../experiments/schemas/experiment.schema';
import { ExperimentMetric } from '../experiments/schemas/experiment-metric.schema';
import { GuardrailEvent } from './schemas/guardrail-event.schema';
import { ExperimentsService } from '../experiments/experiments.service';
import { ReportsService } from '../reports/reports.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MetricsService } from '../metrics/metrics.service';
import { GUARDRAIL_TRIGGERS_TOTAL } from '../prometheus/metrics.providers';

const promToken = (name: string) => `PROM_METRIC_${name.toUpperCase()}`;

const expId = new Types.ObjectId();
const mockExperiment = {
  _id: expId,
  name: 'Test Experiment',
  status: 'running',
  ownerId: 'owner-1',
};

const mockGuardrail = {
  _id: new Types.ObjectId(),
  experimentId: expId,
  metricKey: 'error_rate',
  isGuardrail: true,
  windowMinutes: 60,
  threshold: 0.05,
  action: 'pause',
};

describe('GuardrailsService', () => {
  let service: GuardrailsService;
  let experimentModel: { find: jest.Mock };
  let experimentMetricModel: { find: jest.Mock };
  let guardrailEventModel: { create: jest.Mock };
  let experimentsService: { pause: jest.Mock; rollbackToControl: jest.Mock };
  let reportsService: { generateReport: jest.Mock };
  let notificationsService: { send: jest.Mock };
  let guardrailTriggersTotal: { inc: jest.Mock };

  beforeEach(async () => {
    experimentModel = {
      find: jest.fn().mockResolvedValue([]),
    };
    experimentMetricModel = {
      find: jest.fn().mockResolvedValue([]),
    };
    guardrailEventModel = {
      create: jest.fn().mockResolvedValue({}),
    };
    experimentsService = {
      pause: jest.fn().mockResolvedValue({}),
      rollbackToControl: jest.fn().mockResolvedValue({}),
    };
    reportsService = {
      generateReport: jest.fn().mockResolvedValue({
        variants: [
          { metrics: { error_rate: 0.1 } },
          { metrics: { error_rate: 0.08 } },
        ],
      }),
    };
    notificationsService = {
      send: jest.fn().mockResolvedValue(undefined),
    };
    guardrailTriggersTotal = { inc: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GuardrailsService,
        { provide: getModelToken(Experiment.name), useValue: experimentModel },
        {
          provide: getModelToken(ExperimentMetric.name),
          useValue: experimentMetricModel,
        },
        {
          provide: getModelToken(GuardrailEvent.name),
          useValue: guardrailEventModel,
        },
        { provide: ExperimentsService, useValue: experimentsService },
        { provide: ReportsService, useValue: reportsService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: MetricsService, useValue: {} },
        {
          provide: promToken(GUARDRAIL_TRIGGERS_TOTAL),
          useValue: guardrailTriggersTotal,
        },
      ],
    }).compile();

    service = module.get<GuardrailsService>(GuardrailsService);
  });

  describe('checkGuardrails', () => {
    it('does nothing when no running experiments', async () => {
      experimentModel.find.mockResolvedValue([]);

      await service.checkGuardrails();

      expect(reportsService.generateReport).not.toHaveBeenCalled();
      expect(experimentsService.pause).not.toHaveBeenCalled();
      expect(guardrailEventModel.create).not.toHaveBeenCalled();
    });

    it('skips guardrails without windowMinutes or threshold', async () => {
      experimentModel.find.mockResolvedValue([mockExperiment]);
      experimentMetricModel.find.mockResolvedValue([
        { ...mockGuardrail, windowMinutes: undefined },
        { ...mockGuardrail, threshold: undefined },
      ]);

      await service.checkGuardrails();

      expect(reportsService.generateReport).not.toHaveBeenCalled();
    });

    it('calls pause and records event when metric exceeds threshold (action pause)', async () => {
      experimentModel.find.mockResolvedValue([mockExperiment]);
      experimentMetricModel.find.mockResolvedValue([mockGuardrail]);
      reportsService.generateReport.mockResolvedValue({
        variants: [
          { metrics: { error_rate: 0.1 } },
          { metrics: { error_rate: 0.1 } },
        ],
      });

      await service.checkGuardrails();

      expect(reportsService.generateReport).toHaveBeenCalledWith(
        expId.toString(),
        expect.any(Date),
        expect.any(Date),
      );
      expect(guardrailTriggersTotal.inc).toHaveBeenCalledWith({
        action: 'pause',
        metricKey: 'error_rate',
      });
      expect(experimentsService.pause).toHaveBeenCalledWith(
        expId.toString(),
        expect.stringContaining('Guardrail triggered'),
      );
      expect(guardrailEventModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          experimentId: expId,
          metricKey: 'error_rate',
          threshold: 0.05,
          action: 'pause',
        }),
      );
      const expectedGuardrailPayload: {
        type: string;
        severity: string;
        title: unknown;
      } = {
        type: 'guardrail.triggered',
        severity: 'critical',
        title: expect.stringContaining('Guardrail'),
      };
      expect(notificationsService.send).toHaveBeenCalledWith(
        expect.objectContaining(expectedGuardrailPayload),
      );
    });

    it('calls rollbackToControl when action is rollback', async () => {
      experimentModel.find.mockResolvedValue([mockExperiment]);
      experimentMetricModel.find.mockResolvedValue([
        { ...mockGuardrail, action: 'rollback' },
      ]);
      // Mock report shape for guardrail rollback test

      const metrics = { error_rate: 0.2 } as Record<string, number>;
      const variantRow: { metrics: Record<string, number> } = { metrics };
      const variants: Array<{ metrics: Record<string, number> }> = [
        variantRow,
        variantRow,
      ];
      reportsService.generateReport.mockResolvedValue({ variants });

      await service.checkGuardrails();

      expect(experimentsService.rollbackToControl).toHaveBeenCalledWith(
        expId.toString(),
        expect.stringContaining('Guardrail triggered'),
      );
      expect(experimentsService.pause).not.toHaveBeenCalled();
      expect(guardrailEventModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'rollback' }),
      );
    });

    it('does not trigger when metric value is below threshold', async () => {
      experimentModel.find.mockResolvedValue([mockExperiment]);
      experimentMetricModel.find.mockResolvedValue([mockGuardrail]);
      reportsService.generateReport.mockResolvedValue({
        variants: [
          { metrics: { error_rate: 0.01 } },
          { metrics: { error_rate: 0.02 } },
        ],
      });

      await service.checkGuardrails();

      expect(experimentsService.pause).not.toHaveBeenCalled();
      expect(guardrailEventModel.create).not.toHaveBeenCalled();
      expect(notificationsService.send).not.toHaveBeenCalled();
    });
  });
});
