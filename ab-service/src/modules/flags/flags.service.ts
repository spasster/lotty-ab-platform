import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  FeatureFlag,
  FeatureFlagDocument,
  FlagType,
} from './schemas/feature-flag.schema';
import { CreateFlagDto } from './dto/create-flag.dto';
import { UpdateFlagRecommendedDto } from './dto/update-flag-recommended.dto';

@Injectable()
export class FlagsService {
  constructor(
    @InjectModel(FeatureFlag.name)
    private readonly featureFlagModel: Model<FeatureFlagDocument>,
  ) {}

  private assertValueMatchesType(
    value: unknown,
    type: FlagType,
  ): value is string | number | boolean {
    switch (type) {
      case 'string':
        if (typeof value !== 'string') return false;
        break;
      case 'number':
        if (typeof value !== 'number') return false;
        break;
      case 'boolean':
        if (typeof value !== 'boolean') return false;
        break;
      default:
        return false;
    }
    return true;
  }

  async create(dto: CreateFlagDto): Promise<FeatureFlagDocument> {
    const existing = await this.featureFlagModel.findOne({ key: dto.key });
    if (existing) {
      throw new ConflictException(
        `Feature flag with key "${dto.key}" already exists`,
      );
    }

    if (!this.assertValueMatchesType(dto.defaultValue, dto.type)) {
      throw new BadRequestException(
        `defaultValue must match type "${dto.type}" (got ${typeof dto.defaultValue})`,
      );
    }

    const flag = new this.featureFlagModel({
      key: dto.key,
      type: dto.type,
      defaultValue: dto.defaultValue,
      description: dto.description,
      status: 'active',
      recommendedMetrics: dto.recommendedMetrics,
    });
    return flag.save();
  }

  async findAll(): Promise<FeatureFlagDocument[]> {
    return this.featureFlagModel
      .find({ status: 'active' })
      .sort({ key: 1 })
      .exec();
  }

  async findByKey(key: string): Promise<FeatureFlagDocument> {
    const flag = await this.featureFlagModel.findOne({ key, status: 'active' });
    if (!flag) {
      throw new NotFoundException(`Feature flag with key "${key}" not found`);
    }
    return flag;
  }

  async updateDefaultValue(
    key: string,
    newValue: string | number | boolean,
  ): Promise<FeatureFlagDocument> {
    const flag = await this.featureFlagModel.findOne({ key, status: 'active' });
    if (!flag) {
      throw new NotFoundException(`Feature flag with key "${key}" not found`);
    }

    if (!this.assertValueMatchesType(newValue, flag.type)) {
      throw new BadRequestException(
        `defaultValue must match type "${flag.type}" (got ${typeof newValue})`,
      );
    }

    flag.defaultValue = newValue;
    return flag.save();
  }

  async updateRecommendedMetrics(
    key: string,
    dto: UpdateFlagRecommendedDto,
  ): Promise<FeatureFlagDocument> {
    const flag = await this.featureFlagModel.findOne({ key, status: 'active' });
    if (!flag) {
      throw new NotFoundException(`Feature flag with key "${key}" not found`);
    }
    if (dto.recommendedMetrics !== undefined) {
      flag.recommendedMetrics = dto.recommendedMetrics;
    }
    return flag.save();
  }
}
