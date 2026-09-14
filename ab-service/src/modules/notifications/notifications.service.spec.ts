import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { getQueueToken } from '@nestjs/bull';
import { Types } from 'mongoose';
import { NotificationsService } from './notifications.service';
import { Notification } from './schemas/notification.schema';
import { User } from '../users/schemas/user.schema';
import { Team } from '../teams/schemas/team.schema';
import { Experiment } from '../experiments/schemas/experiment.schema';
import { ExperimentVariant } from '../experiments/schemas/experiment-variant.schema';
import { TelegramService } from './telegram.service';
import { EmailService } from './email.service';
import { NOTIFICATION_QUEUE } from './notification.queue';

function chainMock<T>(value: T) {
  return {
    exec: jest.fn().mockResolvedValue(value),
    then: (resolve: (v: T) => void) => resolve(value),
  };
}

describe('NotificationsService', () => {
  let service: NotificationsService;
  let notificationModel: jest.Mock;
  let notificationSave: jest.Mock;
  let userModel: { find: jest.Mock; findById: jest.Mock };
  let teamModel: { findById: jest.Mock };
  let experimentModel: { findById: jest.Mock };
  let variantModel: { find: jest.Mock };
  let telegramService: { send: jest.Mock };
  let emailService: { send: jest.Mock };
  let notificationQueue: { add: jest.Mock };

  const adminUser = {
    _id: new Types.ObjectId(),
    email: 'admin@test.com',
    status: 'active',
    role: 'admin',
    notificationSettings: {
      telegram: { enabled: true, chatId: 'tg-123' },
    },
  };

  const ownerUser = {
    _id: new Types.ObjectId(),
    email: 'owner@test.com',
    status: 'active',
    notificationSettings: {
      email: { enabled: true, address: 'owner@test.com' },
    },
  };

  const dualUser = {
    _id: new Types.ObjectId(),
    email: 'dual@test.com',
    status: 'active',
    notificationSettings: {
      telegram: { enabled: true, chatId: 'tg-dual' },
      email: { enabled: true, address: 'dual@test.com' },
    },
  };

  beforeEach(async () => {
    notificationSave = jest.fn().mockResolvedValue(undefined);
    notificationModel = jest.fn().mockImplementation(() => ({
      save: notificationSave,
      deliveryStatus: {},
    }));

    userModel = {
      find: jest.fn().mockResolvedValue([adminUser]),
      findById: jest.fn().mockReturnValue(chainMock(null)),
    };

    teamModel = {
      findById: jest.fn().mockReturnValue(chainMock(null)),
    };

    experimentModel = {
      findById: jest.fn().mockReturnValue(chainMock(null)),
    };

    variantModel = {
      find: jest.fn().mockReturnValue(chainMock([])),
    };

    telegramService = { send: jest.fn().mockResolvedValue(undefined) };
    emailService = { send: jest.fn().mockResolvedValue(undefined) };
    notificationQueue = { add: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: getModelToken(Notification.name),
          useValue: notificationModel,
        },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Team.name), useValue: teamModel },
        { provide: getModelToken(Experiment.name), useValue: experimentModel },
        {
          provide: getModelToken(ExperimentVariant.name),
          useValue: variantModel,
        },
        { provide: TelegramService, useValue: telegramService },
        { provide: EmailService, useValue: emailService },
        {
          provide: getQueueToken(NOTIFICATION_QUEUE),
          useValue: notificationQueue,
        },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  describe('send', () => {
    const basePayload = {
      type: 'experiment.created',
      title: 'Test',
      message: 'Test message',
      experimentId: new Types.ObjectId().toString(),
      ownerId: ownerUser._id.toString(),
    };

    it('enqueues payload to notification queue with retry options', async () => {
      await service.send(basePayload);

      expect(notificationQueue.add).toHaveBeenCalledTimes(1);
      expect(notificationQueue.add).toHaveBeenCalledWith(
        basePayload,
        expect.objectContaining({
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
        }),
      );
    });
  });

  describe('deliver', () => {
    const basePayload = {
      type: 'experiment.created',
      title: 'Test',
      message: 'Test message',
      experimentId: new Types.ObjectId().toString(),
      ownerId: ownerUser._id.toString(),
    };

    it('sends to team Telegram channel when experiment has team with telegram channel', async () => {
      const teamId = new Types.ObjectId();
      experimentModel.findById.mockReturnValue(
        chainMock({ _id: basePayload.experimentId, teamId }),
      );
      teamModel.findById.mockReturnValue(
        chainMock({
          notificationChannelId: 'tg-team-456',
          notificationChannelType: 'telegram',
        }),
      );
      userModel.findById.mockReturnValue(chainMock(ownerUser));

      await service.deliver(basePayload);

      expect(telegramService.send).toHaveBeenCalledWith(
        'tg-team-456',
        expect.stringContaining('Test'),
        undefined,
      );
    });

    it('does not send to team channel when channel type is not set', async () => {
      const teamId = new Types.ObjectId();
      experimentModel.findById.mockReturnValue(
        chainMock({ _id: basePayload.experimentId, teamId }),
      );
      teamModel.findById.mockReturnValue(
        chainMock({
          notificationChannelId: null,
          notificationChannelType: null,
        }),
      );
      userModel.findById.mockReturnValue(chainMock(ownerUser));

      await service.deliver(basePayload);

      expect(telegramService.send.mock.calls.every(([id]) => id !== null)).toBe(
        true,
      );
    });

    it('does not send to team channel when payload has no experimentId', async () => {
      await service.deliver({ ...basePayload, experimentId: undefined });

      expect(experimentModel.findById).not.toHaveBeenCalled();
      expect(teamModel.findById).not.toHaveBeenCalled();
    });

    it('sends Telegram to recipient when telegram is configured', async () => {
      userModel.find.mockResolvedValue([adminUser]);
      userModel.findById.mockReturnValue(chainMock(null));

      await service.deliver(basePayload);

      expect(telegramService.send).toHaveBeenCalledWith(
        'tg-123',
        expect.stringContaining('Test'),
        undefined,
      );
      expect(notificationSave).toHaveBeenCalled();
    });

    it('sends email to recipient when email is configured', async () => {
      userModel.find.mockResolvedValue([ownerUser]);
      userModel.findById.mockReturnValue(chainMock(ownerUser));

      await service.deliver(basePayload);

      expect(emailService.send).toHaveBeenCalledWith(
        'owner@test.com',
        expect.stringContaining('[A/B Platform]'),
        expect.stringContaining('Test'),
      );
      expect(notificationSave).toHaveBeenCalled();
    });

    it('sends both Telegram and email when both are configured', async () => {
      userModel.find.mockResolvedValue([dualUser]);
      userModel.findById.mockReturnValue(chainMock(dualUser));

      await service.deliver(basePayload);

      expect(telegramService.send).toHaveBeenCalledWith(
        'tg-dual',
        expect.stringContaining('Test'),
        undefined,
      );
      expect(emailService.send).toHaveBeenCalledWith(
        'dual@test.com',
        expect.stringContaining('[A/B Platform]'),
        expect.stringContaining('Test'),
      );
      expect(notificationSave).toHaveBeenCalled();
    });

    it('does not create notification record when no recipients', async () => {
      userModel.find.mockResolvedValue([]);

      await service.deliver(basePayload);

      expect(notificationModel).not.toHaveBeenCalled();
      expect(notificationSave).not.toHaveBeenCalled();
    });

    it('uses user.email as fallback when email.address is not set', async () => {
      const userNoAddress = {
        _id: new Types.ObjectId(),
        email: 'fallback@test.com',
        status: 'active',
        notificationSettings: {
          email: { enabled: true },
        },
      };
      userModel.find.mockResolvedValue([userNoAddress]);
      userModel.findById.mockReturnValue(chainMock(null));

      await service.deliver(basePayload);

      expect(emailService.send).toHaveBeenCalledWith(
        'fallback@test.com',
        expect.any(String),
        expect.any(String),
      );
    });

    it('getNotifications returns user notifications', async () => {
      const mockFind = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
      });
      const module2 = await Test.createTestingModule({
        providers: [
          NotificationsService,
          {
            provide: getModelToken(Notification.name),
            useValue: { find: mockFind },
          },
          { provide: getModelToken(User.name), useValue: userModel },
          { provide: getModelToken(Team.name), useValue: teamModel },
          {
            provide: getModelToken(Experiment.name),
            useValue: experimentModel,
          },
          {
            provide: getModelToken(ExperimentVariant.name),
            useValue: variantModel,
          },
          { provide: TelegramService, useValue: telegramService },
          { provide: EmailService, useValue: emailService },
          {
            provide: getQueueToken(NOTIFICATION_QUEUE),
            useValue: { add: jest.fn().mockResolvedValue(undefined) },
          },
        ],
      }).compile();
      const svc = module2.get<NotificationsService>(NotificationsService);

      await svc.getNotifications(ownerUser._id.toString(), 10);

      expect(mockFind).toHaveBeenCalledWith({
        recipientIds: ownerUser._id.toString(),
      });
    });

    it('markAsRead updates notification', async () => {
      const mockFindByIdAndUpdate = jest.fn().mockResolvedValue(undefined);
      const module2 = await Test.createTestingModule({
        providers: [
          NotificationsService,
          {
            provide: getModelToken(Notification.name),
            useValue: { findByIdAndUpdate: mockFindByIdAndUpdate },
          },
          { provide: getModelToken(User.name), useValue: userModel },
          { provide: getModelToken(Team.name), useValue: teamModel },
          {
            provide: getModelToken(Experiment.name),
            useValue: experimentModel,
          },
          {
            provide: getModelToken(ExperimentVariant.name),
            useValue: variantModel,
          },
          { provide: TelegramService, useValue: telegramService },
          { provide: EmailService, useValue: emailService },
          {
            provide: getQueueToken(NOTIFICATION_QUEUE),
            useValue: { add: jest.fn().mockResolvedValue(undefined) },
          },
        ],
      }).compile();
      const svc = module2.get<NotificationsService>(NotificationsService);

      await svc.markAsRead(new Types.ObjectId().toString());

      const expectedUpdate: { read: boolean; readAt: unknown } = {
        read: true,
        readAt: expect.any(Date),
      };
      expect(mockFindByIdAndUpdate).toHaveBeenCalledWith(
        expect.any(String),
        expectedUpdate,
      );
    });
  });
});
