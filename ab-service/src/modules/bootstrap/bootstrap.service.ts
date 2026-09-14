import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthService } from '../auth/auth.service';
import { User, UserDocument } from '../users/schemas/user.schema';

@Injectable()
export class BootstrapService implements OnModuleInit {
  private readonly logger = new Logger(BootstrapService.name);

  constructor(
    private configService: ConfigService,
    private authService: AuthService,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
  ) {}

  async onModuleInit() {
    const email = this.configService.get<string>('admin.email');
    const password = this.configService.get<string>('admin.password');

    if (!email || !password) {
      return;
    }

    const adminExists = await this.userModel.exists({ role: 'admin' });
    if (adminExists) {
      return;
    }

    await this.authService.createUserByAdmin({
      email,
      password,
      name: this.configService.get<string>('admin.name') || 'Admin',
      role: 'admin',
    });

    this.logger.log('First admin created from env');
  }
}
