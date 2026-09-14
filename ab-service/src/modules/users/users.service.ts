import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema';
import { UpdateNotificationSettingsDto } from './dto/update-notification-settings.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
  ) {}

  async findById(userId: string): Promise<UserDocument> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException(`User with id "${userId}" not found`);
    }
    return user;
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email }).exec();
  }

  async findByRole(role: string): Promise<UserDocument[]> {
    return this.userModel.find({ role, status: 'active' }).exec();
  }

  async generateTelegramToken(userId: string): Promise<string> {
    const user = await this.findById(userId);

    const token = `tg_${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`;
    const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    user.telegramToken = token;
    user.telegramTokenExpiry = expiry;
    await user.save();

    return token;
  }

  async linkTelegramChatId(
    token: string,
    chatId: string,
  ): Promise<UserDocument> {
    const user = await this.userModel.findOne({ telegramToken: token }).exec();

    if (!user) {
      throw new NotFoundException('Invalid or expired token');
    }

    if (!user.telegramTokenExpiry || user.telegramTokenExpiry < new Date()) {
      throw new BadRequestException('Token has expired');
    }

    if (!user.notificationSettings) {
      user.notificationSettings = { telegram: { enabled: true } };
    }

    user.notificationSettings.telegram = {
      chatId,
      enabled: true,
    };
    user.markModified('notificationSettings');

    // Invalidate token after use
    user.telegramToken = undefined;
    user.telegramTokenExpiry = undefined;

    await user.save();
    return user;
  }

  async updateNotificationSettings(
    userId: string,
    settings: UpdateNotificationSettingsDto,
  ): Promise<UserDocument> {
    const user = await this.findById(userId);

    if (!user.notificationSettings) {
      user.notificationSettings = {};
    }

    if (settings.telegram) {
      user.notificationSettings.telegram = {
        ...user.notificationSettings.telegram,
        ...settings.telegram,
      };
    }

    if (settings.email) {
      user.notificationSettings.email = {
        ...user.notificationSettings.email,
        ...settings.email,
      };
    }

    user.markModified('notificationSettings');
    await user.save();
    return user;
  }

  async findActiveAdmins(): Promise<UserDocument[]> {
    return this.userModel.find({ role: 'admin', status: 'active' }).exec();
  }

  async findActiveApprovers(): Promise<UserDocument[]> {
    return this.userModel.find({ role: 'approver', status: 'active' }).exec();
  }

  async findAll(): Promise<UserDocument[]> {
    return this.userModel.find().sort({ createdAt: -1 }).exec();
  }

  async updateRole(userId: string, role: string): Promise<UserDocument> {
    const user = await this.findById(userId);

    const validRoles = ['admin', 'approver', 'experimenter', 'viewer'];
    if (!validRoles.includes(role)) {
      throw new BadRequestException(`Invalid role: ${role}`);
    }

    user.role = role;
    await user.save();
    return user;
  }

  async updateStatus(userId: string, status: string): Promise<UserDocument> {
    const user = await this.findById(userId);

    const validStatuses = ['active', 'inactive'];
    if (!validStatuses.includes(status)) {
      throw new BadRequestException(`Invalid status: ${status}`);
    }

    user.status = status;
    await user.save();
    return user;
  }

  async assignToTeam(
    userId: string,
    teamId: string | null,
  ): Promise<UserDocument> {
    const user = await this.findById(userId);

    if (teamId) {
      if (!Types.ObjectId.isValid(teamId)) {
        throw new BadRequestException('Invalid team ID');
      }
      user.teamId = new Types.ObjectId(teamId);
    } else {
      user.teamId = undefined;
    }

    await user.save();
    return user;
  }
}
