import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bull';
import { NotificationsService } from './notifications.service';
import { NotificationsProcessor } from './notifications.processor';
import { TelegramService } from './telegram.service';
import { EmailService } from './email.service';
import { TelegramController } from './telegram.controller';
import {
  Notification,
  NotificationSchema,
} from './schemas/notification.schema';
import { NOTIFICATION_QUEUE } from './notification.queue';
import { UsersModule } from '../users/users.module';
import { TeamsModule } from '../teams/teams.module';
import { ExperimentsModule } from '../experiments/experiments.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
    ]),
    BullModule.registerQueue({ name: NOTIFICATION_QUEUE }),
    UsersModule,
    TeamsModule,
    forwardRef(() => ExperimentsModule),
  ],
  controllers: [TelegramController],
  providers: [
    NotificationsService,
    NotificationsProcessor,
    TelegramService,
    EmailService,
  ],
  exports: [NotificationsService, TelegramService, EmailService],
})
export class NotificationsModule {}
