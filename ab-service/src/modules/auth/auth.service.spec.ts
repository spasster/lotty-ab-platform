import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from '../users/schemas/user.schema';

jest.mock('bcrypt');

const mockUser = (overrides = {}) => ({
  _id: { toString: () => '507f1f77bcf86cd799439011' },
  email: 'admin@test.com',
  passwordHash: '$2b$10$hashedpassword',
  name: 'Admin',
  role: 'admin',
  status: 'active',
  teamId: null,
  telegramToken: null,
  telegramTokenExpiry: null,
  save: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('AuthService', () => {
  let service: AuthService;
  let userModel: Record<string, jest.Mock>;
  let jwtService: { sign: jest.Mock };

  beforeEach(async () => {
    userModel = {
      findOne: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
    };
    jwtService = { sign: jest.fn().mockReturnValue('jwt-token-123') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('login', () => {
    it('returns accessToken and user on valid credentials', async () => {
      const user = mockUser();
      userModel.findOne.mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.login({
        email: 'admin@test.com',
        password: 'admin123',
      });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('user');
      expect(result.user.email).toBe('admin@test.com');
      expect(jwtService.sign).toHaveBeenCalled();
    });

    it('throws UnauthorizedException when user not found', async () => {
      userModel.findOne.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@test.com', password: 'pass123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException on wrong password', async () => {
      userModel.findOne.mockResolvedValue(mockUser());
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({ email: 'admin@test.com', password: 'wrongpass' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when user is inactive', async () => {
      userModel.findOne.mockResolvedValue(mockUser({ status: 'inactive' }));
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(
        service.login({ email: 'admin@test.com', password: 'admin123' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('createUserByAdmin', () => {
    it('creates a new user and returns sanitised profile', async () => {
      userModel.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');
      userModel.create.mockResolvedValue(
        mockUser({ email: 'new@test.com', name: 'New', role: 'experimenter' }),
      );

      const result = await service.createUserByAdmin({
        email: 'new@test.com',
        password: 'pass1234',
        name: 'New',
        role: 'experimenter',
      });

      expect(result).toHaveProperty('id');
      expect(result.email).toBe('new@test.com');
      expect(userModel.create).toHaveBeenCalled();
    });

    it('throws ConflictException when email already exists', async () => {
      userModel.findOne.mockResolvedValue(mockUser());

      await expect(
        service.createUserByAdmin({
          email: 'admin@test.com',
          password: 'pass1234',
          name: 'Dup',
          role: 'viewer',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });
});
