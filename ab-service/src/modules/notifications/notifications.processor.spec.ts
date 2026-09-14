import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bull';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';
import type { NotificationPayload } from './notifications.service';

describe('NotificationsProcessor', () => {
  let processor: NotificationsProcessor;
  let notificationsService: { deliver: jest.Mock };

  const payload: NotificationPayload = {
    type: 'experiment.created',
    title: 'Test',
    message: 'Test message',
  };

  beforeEach(async () => {
    notificationsService = { deliver: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsProcessor,
        {
          provide: NotificationsService,
          useValue: notificationsService,
        },
      ],
    }).compile();

    processor = module.get<NotificationsProcessor>(NotificationsProcessor);
  });

  it('calls deliver with job.data on process', async () => {
    const job = { id: 'job-1', data: payload } as Job<NotificationPayload>;

    await processor.handleNotification(job);

    expect(notificationsService.deliver).toHaveBeenCalledTimes(1);
    expect(notificationsService.deliver).toHaveBeenCalledWith(payload);
  });

  it('rethrows when deliver throws so Bull can retry', async () => {
    const err = new Error('Delivery failed');
    notificationsService.deliver.mockRejectedValueOnce(err);
    const job = { id: 'job-2', data: payload } as Job<NotificationPayload>;

    await expect(processor.handleNotification(job)).rejects.toThrow(
      'Delivery failed',
    );
    expect(notificationsService.deliver).toHaveBeenCalledWith(payload);
  });
});
