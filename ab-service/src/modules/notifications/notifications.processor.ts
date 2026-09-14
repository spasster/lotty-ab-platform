import { Processor, Process, OnQueueFailed } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import type { Job } from 'bull';
import { NotificationsService } from './notifications.service';
import type { NotificationPayload } from './notifications.service';
import { NOTIFICATION_QUEUE } from './notification.queue';

@Processor(NOTIFICATION_QUEUE)
export class NotificationsProcessor {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly notificationsService: NotificationsService) {}

  @Process()
  async handleNotification(job: Job<NotificationPayload>): Promise<void> {
    try {
      await this.notificationsService.deliver(job.data);
    } catch (error) {
      this.logger.error(
        `Failed to deliver notification ${job.id}: ${(error as Error).message}`,
        (error as Error)?.stack,
      );
      throw error;
    }
  }

  @OnQueueFailed()
  onFailed(job: Job<NotificationPayload>, error: Error): void {
    this.logger.warn(
      `Notification job ${job.id} failed after all retries: ${error.message}`,
    );
  }
}
