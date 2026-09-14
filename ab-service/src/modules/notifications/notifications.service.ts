import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Notification,
  NotificationDocument,
} from './schemas/notification.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { TelegramService } from './telegram.service';
import { EmailService } from './email.service';
import { Team, TeamDocument } from '../teams/schemas/team.schema';
import {
  Experiment,
  ExperimentDocument,
} from '../experiments/schemas/experiment.schema';
import {
  ExperimentVariant,
  ExperimentVariantDocument,
} from '../experiments/schemas/experiment-variant.schema';
import { NOTIFICATION_QUEUE } from './notification.queue';

export interface NotificationPayload {
  type: string;
  severity?: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  data?: any;
  experimentId?: string;
  ownerId?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name)
    private notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(Team.name)
    private teamModel: Model<TeamDocument>,
    @InjectModel(Experiment.name)
    private experimentModel: Model<ExperimentDocument>,
    @InjectModel(ExperimentVariant.name)
    private variantModel: Model<ExperimentVariantDocument>,
    private telegramService: TelegramService,
    private emailService: EmailService,
    @InjectQueue(NOTIFICATION_QUEUE)
    private readonly notificationQueue: Queue,
  ) {}

  /** Enqueue notification for async delivery. Actual send happens in NotificationsProcessor. */
  async send(payload: NotificationPayload): Promise<void> {
    await this.notificationQueue.add(payload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
    });
    this.logger.log(`Notification enqueued: ${payload.type}`);
  }

  /** Perform actual delivery (Telegram + email + DB). Called by NotificationsProcessor. */
  async deliver(payload: NotificationPayload): Promise<void> {
    this.logger.log(`Delivering notification: ${payload.type}`);

    let experimentDetails: {
      experiment: ExperimentDocument;
      variants: ExperimentVariantDocument[];
    } | null = null;
    if (payload.experimentId) {
      const experiment = await this.experimentModel
        .findById(new Types.ObjectId(payload.experimentId))
        .exec();
      if (experiment) {
        const variants = await this.variantModel
          .find({ experimentId: new Types.ObjectId(payload.experimentId) })
          .exec();
        experimentDetails = { experiment, variants };
      }
    }

    const formattedMessage = this.formatMessage(payload, experimentDetails);
    const subject = `[A/B Platform] ${payload.title}`;

    // 1. Send to team Telegram channel (if experiment has team with channel configured)
    if (payload.experimentId && experimentDetails) {
      try {
        const { experiment } = experimentDetails;
        if (experiment.teamId) {
          const team = await this.teamModel.findById(experiment.teamId).exec();
          if (
            team?.notificationChannelId &&
            team?.notificationChannelType === 'telegram'
          ) {
            await this.telegramService.send(
              team.notificationChannelId,
              this.escapeTelegramMarkdown(formattedMessage),
              payload.severity,
            );
            this.logger.log('Team Telegram channel notified');
          }
        }
      } catch (error) {
        this.logger.error(
          'Failed to send to team channel',
          (error as Error)?.stack,
        );
      }
    }

    // 2. Determine recipients
    const recipients = await this.resolveRecipients(payload);

    if (recipients.length === 0) {
      this.logger.log('No recipients found, skipping notification record');
      return;
    }

    this.logger.log(`Recipients: ${recipients.map((r) => r.email).join(', ')}`);

    // 3. Create notification record
    const notification = new this.notificationModel({
      type: payload.type,
      severity: payload.severity || 'info',
      title: payload.title,
      message: payload.message,
      data: payload.data,
      recipientIds: recipients.map((r) => r._id),
      deliveryStatus: {},
    });

    // 4. Send to each recipient via all configured channels (Telegram AND email)
    for (const recipient of recipients) {
      // Re-fetch user to get latest notificationSettings (e.g. telegram linked in same session)
      const freshUser = await this.userModel.findById(recipient._id).exec();
      const settings =
        freshUser?.notificationSettings ?? recipient.notificationSettings;

      // Telegram
      if (settings?.telegram?.enabled && settings?.telegram?.chatId) {
        try {
          await this.telegramService.send(
            settings.telegram.chatId,
            this.escapeTelegramMarkdown(formattedMessage),
            payload.severity,
          );
          notification.deliveryStatus.telegram = {
            sent: true,
            sentAt: new Date(),
          };
        } catch (error) {
          notification.deliveryStatus.telegram = {
            sent: false,
            error: (error as Error).message,
          };
          this.logger.error(
            `Failed to send Telegram to ${recipient.email}`,
            (error as Error)?.stack,
          );
        }
      }

      // Email
      const emailAddress = settings?.email?.address || recipient.email;
      if (settings?.email?.enabled && emailAddress) {
        try {
          await this.emailService.send(emailAddress, subject, formattedMessage);
          notification.deliveryStatus.email = {
            sent: true,
            sentAt: new Date(),
          };
        } catch (error) {
          notification.deliveryStatus.email = {
            sent: false,
            error: (error as Error).message,
          };
          this.logger.error(
            `Failed to send email to ${recipient.email}`,
            (error as Error)?.stack,
          );
        }
      }
    }

    await notification.save();
    this.logger.log(`Notification sent to ${recipients.length} recipients`);
  }

  private async resolveRecipients(
    payload: NotificationPayload,
  ): Promise<UserDocument[]> {
    const recipients: UserDocument[] = [];

    // Admins receive EVERYTHING
    const admins = await this.userModel.find({
      role: 'admin',
      status: 'active',
    });
    recipients.push(...admins);

    // Experiment owner (if specified)
    if (payload.ownerId) {
      const owner = await this.userModel.findById(payload.ownerId);
      if (owner && owner.status === 'active') {
        recipients.push(owner);
      }
    }

    // Review requested → notify team approvers or all approvers (fallback)
    if (
      payload.type === 'experiment.review_requested' &&
      payload.experimentId
    ) {
      const experiment = await this.experimentModel.findById(
        new Types.ObjectId(payload.experimentId),
      );

      if (experiment?.teamId) {
        const team = await this.teamModel.findById(experiment.teamId);
        if (team) {
          const approvers = await this.userModel.find({
            _id: { $in: team.approverIds },
            status: 'active',
          });
          recipients.push(...approvers);
        }
      }
    }

    // Deduplication (by _id)
    const uniqueRecipients = Array.from(
      new Map(recipients.map((r) => [r._id.toString(), r])).values(),
    );

    return uniqueRecipients;
  }

  private formatMessage(
    payload: NotificationPayload,
    experimentDetails?: {
      experiment: ExperimentDocument;
      variants: ExperimentVariantDocument[];
    } | null,
  ): string {
    const icon = this.getSeverityIcon(payload.severity);
    let body = `
${icon} *${payload.title}*

${payload.message}`;

    if (experimentDetails) {
      const { experiment, variants } = experimentDetails;
      const variantParts = variants.map((v) => {
        const label = v.isControl
          ? `${v.name} (control, ${v.weight}%)`
          : `${v.name} (${v.weight}%)`;
        return label;
      });
      body += `

——
Flag: ${experiment.flagKey}
Status: ${experiment.status}
Traffic: ${experiment.trafficAllocation}%
Variants: ${variantParts.join(', ')}`;
    }

    return body.trim();
  }

  private getSeverityIcon(severity?: string): string {
    switch (severity) {
      case 'critical':
        return '🚨';
      case 'warning':
        return '⚠️';
      case 'info':
        return 'ℹ️';
      default:
        return '📬';
    }
  }

  /** Escape Telegram Markdown v1 special chars so parse_mode does not break on dynamic text (e.g. error_rate). */
  private escapeTelegramMarkdown(text: string): string {
    // eslint-disable-next-line no-useless-escape -- [ must be escaped in regex character class
    return text.replace(/([_*`\[])/g, '\\$1');
  }

  async getNotifications(
    userId: string,
    limit: number = 50,
  ): Promise<NotificationDocument[]> {
    return this.notificationModel
      .find({ recipientIds: userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }

  async markAsRead(notificationId: string): Promise<void> {
    await this.notificationModel.findByIdAndUpdate(notificationId, {
      read: true,
      readAt: new Date(),
    });
  }
}
