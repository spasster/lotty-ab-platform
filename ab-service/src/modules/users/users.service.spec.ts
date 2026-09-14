import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { UsersService } from './users.service';
import { User } from './schemas/user.schema';

const mockUser = {
  _id: new Types.ObjectId(),
  email: 'user@test.com',
  name: 'Test User',
  role: 'experimenter',
  status: 'active',
  save: jest.fn().mockResolvedValue(true),
};

describe('UsersService', () => {
  let service: UsersService;
  let userModel: {
    findById: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
  };

  beforeEach(async () => {
    const save = jest.fn().mockResolvedValue({ ...mockUser });
    userModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ ...mockUser, save }),
      }),
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getModelToken(User.name), useValue: userModel },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('findById', () => {
    it('returns user when found', async () => {
      const user = { ...mockUser, save: jest.fn() };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      const result = await service.findById(mockUser._id.toString());

      expect(result).toEqual(user);
      expect(userModel.findById).toHaveBeenCalledWith(mockUser._id.toString());
    });

    it('throws NotFoundException when user not found', async () => {
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(service.findById(mockUser._id.toString())).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findByEmail', () => {
    it('returns user when found', async () => {
      const user = { ...mockUser };
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      const result = await service.findByEmail('user@test.com');

      expect(result).toEqual(user);
      expect(userModel.findOne).toHaveBeenCalledWith({
        email: 'user@test.com',
      });
    });

    it('returns null when not found', async () => {
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await service.findByEmail('unknown@test.com');

      expect(result).toBeNull();
    });
  });

  describe('findByRole', () => {
    it('returns users with role and active status', async () => {
      const users = [{ ...mockUser, role: 'approver' }];
      userModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue(users),
      });

      const result = await service.findByRole('approver');

      expect(result).toEqual(users);
      expect(userModel.find).toHaveBeenCalledWith({
        role: 'approver',
        status: 'active',
      });
    });
  });

  describe('generateTelegramToken', () => {
    it('returns token and updates user with token and expiry', async () => {
      const user = { ...mockUser, save: jest.fn().mockResolvedValue(true) };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      const result = await service.generateTelegramToken(
        mockUser._id.toString(),
      );

      expect(typeof result).toBe('string');
      expect(result).toMatch(/^tg_/);
      expect(user.telegramToken).toBe(result);
      expect(user.telegramTokenExpiry).toBeInstanceOf(Date);
      expect(user.save).toHaveBeenCalled();
    });
  });

  describe('linkTelegramChatId', () => {
    it('throws NotFoundException when token invalid', async () => {
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.linkTelegramChatId('bad-token', 'chat-123'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when token expired', async () => {
      const user = {
        ...mockUser,
        telegramToken: 'valid',
        telegramTokenExpiry: new Date(Date.now() - 1000),
        save: jest.fn().mockResolvedValue(true),
      };
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await expect(
        service.linkTelegramChatId('valid', 'chat-123'),
      ).rejects.toThrow(BadRequestException);
    });

    it('updates notificationSettings and clears token when valid', async () => {
      const user = {
        ...mockUser,
        telegramToken: 'valid',
        telegramTokenExpiry: new Date(Date.now() + 3600000),
        notificationSettings: undefined,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue(true),
      };
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      const result = await service.linkTelegramChatId('valid', 'chat-123');

      expect(user.notificationSettings?.telegram).toEqual({
        chatId: 'chat-123',
        enabled: true,
      });
      expect(user.telegramToken).toBeUndefined();
      expect(user.telegramTokenExpiry).toBeUndefined();
      expect(user.save).toHaveBeenCalled();
      expect(result).toEqual(user);
    });
  });

  describe('updateNotificationSettings', () => {
    it('merges telegram settings and saves', async () => {
      const user = {
        ...mockUser,
        notificationSettings: { telegram: { enabled: false } },
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue(true),
      };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await service.updateNotificationSettings(mockUser._id.toString(), {
        telegram: { chatId: 'new-chat', enabled: true },
      });

      expect(user.notificationSettings?.telegram).toEqual({
        chatId: 'new-chat',
        enabled: true,
      });
      expect(user.save).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns users sorted by createdAt desc', async () => {
      const users = [{ ...mockUser }];
      userModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(users),
        }),
      });

      const result = await service.findAll();

      expect(result).toEqual(users);
      expect(userModel.find).toHaveBeenCalledWith();
    });
  });

  describe('updateRole', () => {
    it('updates role and saves', async () => {
      const user = { ...mockUser, save: jest.fn().mockResolvedValue(true) };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      const result = await service.updateRole(
        mockUser._id.toString(),
        'approver',
      );

      expect(user.role).toBe('approver');
      expect(user.save).toHaveBeenCalled();
      expect(result).toEqual(user);
    });

    it('throws BadRequestException for invalid role', async () => {
      const user = { ...mockUser, save: jest.fn() };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await expect(
        service.updateRole(mockUser._id.toString(), 'invalid_role'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateStatus', () => {
    it('updates status and saves', async () => {
      const user = { ...mockUser, save: jest.fn().mockResolvedValue(true) };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await service.updateStatus(mockUser._id.toString(), 'inactive');

      expect(user.status).toBe('inactive');
      expect(user.save).toHaveBeenCalled();
    });

    it('throws BadRequestException for invalid status', async () => {
      const user = { ...mockUser, save: jest.fn() };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await expect(
        service.updateStatus(mockUser._id.toString(), 'invalid'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('assignToTeam', () => {
    it('assigns teamId when valid teamId provided', async () => {
      const teamId = new Types.ObjectId();
      const user = {
        ...mockUser,
        teamId: undefined,
        save: jest.fn().mockResolvedValue(true),
      };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await service.assignToTeam(mockUser._id.toString(), teamId.toString());

      expect(user.teamId).toBeDefined();
      expect(user.save).toHaveBeenCalled();
    });

    it('clears teamId when teamId is null', async () => {
      const user = {
        ...mockUser,
        teamId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(true),
      };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await service.assignToTeam(mockUser._id.toString(), null);

      expect(user.teamId).toBeUndefined();
      expect(user.save).toHaveBeenCalled();
    });

    it('throws BadRequestException for invalid team ID', async () => {
      const user = { ...mockUser, save: jest.fn() };
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await expect(
        service.assignToTeam(mockUser._id.toString(), 'not-an-object-id'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findActiveAdmins', () => {
    it('returns users with admin role and active status', async () => {
      const admins = [{ ...mockUser, role: 'admin' }];
      userModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue(admins),
      });

      const result = await service.findActiveAdmins();

      expect(result).toEqual(admins);
      expect(userModel.find).toHaveBeenCalledWith({
        role: 'admin',
        status: 'active',
      });
    });
  });

  describe('findActiveApprovers', () => {
    it('returns users with approver role and active status', async () => {
      const approvers = [{ ...mockUser, role: 'approver' }];
      userModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue(approvers),
      });

      const result = await service.findActiveApprovers();

      expect(result).toEqual(approvers);
      expect(userModel.find).toHaveBeenCalledWith({
        role: 'approver',
        status: 'active',
      });
    });
  });
});
