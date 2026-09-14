import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { FlagsService } from './flags.service';
import { FeatureFlag } from './schemas/feature-flag.schema';
import { CreateFlagDto } from './dto/create-flag.dto';

describe('FlagsService', () => {
  let service: FlagsService;
  let mockFindOne: jest.Mock;
  let mockFind: jest.Mock;
  let MockModel: jest.Mock;

  const createMockDocument = (overrides: Record<string, unknown> = {}) => {
    const doc = {
      key: 'test-flag',
      type: 'string',
      defaultValue: 'default',
      status: 'active',
      save: jest.fn(),
      ...overrides,
    };
    (doc as { save: jest.Mock }).save.mockResolvedValue(doc);
    return doc;
  };

  beforeEach(async () => {
    mockFindOne = jest.fn().mockResolvedValue(null);
    const mockExec = jest.fn().mockResolvedValue([]);
    mockFind = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({ exec: mockExec }),
    });

    MockModel = jest
      .fn()
      .mockImplementation((data: Record<string, unknown>) => {
        const doc = createMockDocument(data);
        return doc;
      });
    MockModel.findOne = mockFindOne;
    MockModel.find = mockFind;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FlagsService,
        {
          provide: getModelToken(FeatureFlag.name),
          useValue: MockModel,
        },
      ],
    }).compile();

    service = module.get<FlagsService>(FlagsService);
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create and return a flag', async () => {
      const dto: CreateFlagDto = {
        key: 'new-flag',
        type: 'string',
        defaultValue: 'value',
      };
      mockFindOne.mockResolvedValue(null);

      const result = await service.create(dto);

      expect(mockFindOne).toHaveBeenCalledWith({ key: 'new-flag' });
      expect(MockModel).toHaveBeenCalledWith(
        expect.objectContaining({
          key: dto.key,
          type: dto.type,
          defaultValue: dto.defaultValue,
          status: 'active',
        }),
      );
      expect(result).toBeDefined();
      expect(result.key).toBe('new-flag');
    });

    it('should throw ConflictException when key already exists', async () => {
      const dto: CreateFlagDto = {
        key: 'existing',
        type: 'boolean',
        defaultValue: true,
      };
      mockFindOne.mockResolvedValue(createMockDocument({ key: 'existing' }));

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
      await expect(service.create(dto)).rejects.toThrow(
        'Feature flag with key "existing" already exists',
      );
    });

    it('should throw BadRequestException when defaultValue does not match type', async () => {
      const dto: CreateFlagDto = {
        key: 'bad-type',
        type: 'number',
        defaultValue: 'not-a-number',
      };
      mockFindOne.mockResolvedValue(null);

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
      await expect(service.create(dto)).rejects.toThrow(
        /defaultValue must match type/,
      );
    });
  });

  describe('findAll', () => {
    it('should return active flags sorted by key', async () => {
      const flags = [
        createMockDocument({ key: 'a' }),
        createMockDocument({ key: 'b' }),
      ];
      const exec = jest.fn().mockResolvedValue(flags);
      mockFind.mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec }),
      });

      const result = await service.findAll();

      expect(mockFind).toHaveBeenCalledWith({ status: 'active' });
      const findChain = mockFind() as { sort: jest.Mock };
      expect(findChain.sort).toHaveBeenCalledWith({ key: 1 });
      expect(result).toEqual(flags);
    });
  });

  describe('findByKey', () => {
    it('should return flag when found', async () => {
      const flag = createMockDocument({ key: 'my-flag' });
      mockFindOne.mockResolvedValue(flag);

      const result = await service.findByKey('my-flag');

      expect(mockFindOne).toHaveBeenCalledWith({
        key: 'my-flag',
        status: 'active',
      });
      expect(result).toEqual(flag);
    });

    it('should throw NotFoundException when flag not found', async () => {
      mockFindOne.mockResolvedValue(null);

      await expect(service.findByKey('missing')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findByKey('missing')).rejects.toThrow(
        'Feature flag with key "missing" not found',
      );
    });
  });

  describe('updateDefaultValue', () => {
    it('should update and return flag when value matches type', async () => {
      const flag = createMockDocument({
        key: 'my-flag',
        type: 'number',
        defaultValue: 1,
      });
      (flag as { defaultValue: number }).defaultValue = 42;
      (flag as { save: jest.Mock }).save.mockResolvedValue(flag);
      mockFindOne.mockResolvedValue(flag);

      const result = await service.updateDefaultValue('my-flag', 42);

      expect(mockFindOne).toHaveBeenCalledWith({
        key: 'my-flag',
        status: 'active',
      });
      expect((flag as { save: jest.Mock }).save).toHaveBeenCalled();
      expect(result.defaultValue).toBe(42);
    });

    it('should throw NotFoundException when flag not found', async () => {
      mockFindOne.mockResolvedValue(null);

      await expect(
        service.updateDefaultValue('missing', 'value'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when new value does not match flag type', async () => {
      const flag = createMockDocument({
        key: 'my-flag',
        type: 'boolean',
        defaultValue: true,
      });
      mockFindOne.mockResolvedValue(flag);

      await expect(
        service.updateDefaultValue('my-flag', 'string-instead-of-bool'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.updateDefaultValue('my-flag', 'string-instead-of-bool'),
      ).rejects.toThrow(/defaultValue must match type/);
    });
  });
});
