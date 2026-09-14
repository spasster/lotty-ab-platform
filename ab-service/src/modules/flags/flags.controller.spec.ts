import { Test, TestingModule } from '@nestjs/testing';
import { FlagsController } from './flags.controller';
import { FlagsService } from './flags.service';
import { CreateFlagDto } from './dto/create-flag.dto';
import { UpdateFlagDefaultDto } from './dto/update-flag-default.dto';
import { ConflictException, NotFoundException } from '@nestjs/common';

describe('FlagsController', () => {
  let controller: FlagsController;

  const mockFlag = {
    key: 'test-flag',
    type: 'string' as const,
    defaultValue: 'default',
    description: 'Test flag',
    status: 'active' as const,
    save: jest.fn(),
    _id: '507f1f77bcf86cd799439011',
  };

  const mockFlagsService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findByKey: jest.fn(),
    updateDefaultValue: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FlagsController],
      providers: [
        {
          provide: FlagsService,
          useValue: mockFlagsService,
        },
      ],
    }).compile();

    controller = module.get<FlagsController>(FlagsController);
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a flag and return it', async () => {
      const dto: CreateFlagDto = {
        key: 'test-flag',
        type: 'string',
        defaultValue: 'default',
        description: 'Test flag',
      };
      mockFlagsService.create.mockResolvedValue(mockFlag);

      const result = await controller.create(dto);

      expect(mockFlagsService.create).toHaveBeenCalledWith(dto);
      expect(result).toEqual(mockFlag);
    });

    it('should throw when service throws ConflictException', async () => {
      const dto: CreateFlagDto = {
        key: 'existing',
        type: 'boolean',
        defaultValue: true,
      };
      mockFlagsService.create.mockRejectedValue(
        new ConflictException(
          'Feature flag with key "existing" already exists',
        ),
      );

      await expect(controller.create(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('findAll', () => {
    it('should return array of flags', async () => {
      mockFlagsService.findAll.mockResolvedValue([mockFlag]);

      const result = await controller.findAll();

      expect(mockFlagsService.findAll).toHaveBeenCalled();
      expect(result).toEqual([mockFlag]);
    });
  });

  describe('findByKey', () => {
    it('should return flag by key', async () => {
      mockFlagsService.findByKey.mockResolvedValue(mockFlag);

      const result = await controller.findByKey('test-flag');

      expect(mockFlagsService.findByKey).toHaveBeenCalledWith('test-flag');
      expect(result).toEqual(mockFlag);
    });

    it('should throw when flag not found', async () => {
      mockFlagsService.findByKey.mockRejectedValue(
        new NotFoundException('Feature flag with key "missing" not found'),
      );

      await expect(controller.findByKey('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateDefaultValue', () => {
    it('should update default value and return flag', async () => {
      const dto: UpdateFlagDefaultDto = { defaultValue: 'new-default' };
      const updated = { ...mockFlag, defaultValue: 'new-default' };
      mockFlagsService.updateDefaultValue.mockResolvedValue(updated);

      const result = await controller.updateDefaultValue('test-flag', dto);

      expect(mockFlagsService.updateDefaultValue).toHaveBeenCalledWith(
        'test-flag',
        'new-default',
      );
      expect(result).toEqual(updated);
    });

    it('should throw when flag not found', async () => {
      const dto: UpdateFlagDefaultDto = { defaultValue: 42 };
      mockFlagsService.updateDefaultValue.mockRejectedValue(
        new NotFoundException('Feature flag with key "missing" not found'),
      );

      await expect(
        controller.updateDefaultValue('missing', dto),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
