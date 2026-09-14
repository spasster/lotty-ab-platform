import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Team, TeamDocument } from './schemas/team.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';

@Injectable()
export class TeamsService {
  constructor(
    @InjectModel(Team.name)
    private teamModel: Model<TeamDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
  ) {}

  async create(dto: CreateTeamDto, adminId: string): Promise<TeamDocument> {
    const approverIds = dto.approverIds.map((id) => new Types.ObjectId(id));
    const memberIds = dto.memberIds?.map((id) => new Types.ObjectId(id)) || [];

    const team = await this.teamModel.create({
      name: dto.name,
      description: dto.description,
      approverIds,
      minApprovals: dto.minApprovals,
      memberIds,
      ownerId: new Types.ObjectId(adminId),
      status: 'active',
    });

    return team;
  }

  async findById(teamId: string): Promise<TeamDocument> {
    if (!Types.ObjectId.isValid(teamId)) {
      throw new BadRequestException('Invalid team id');
    }

    const team = await this.teamModel.findById(teamId).exec();
    if (!team) {
      throw new NotFoundException(`Team with id "${teamId}" not found`);
    }

    return team;
  }

  async findAll(): Promise<TeamDocument[]> {
    return this.teamModel.find().sort({ createdAt: -1 }).exec();
  }

  async update(teamId: string, dto: UpdateTeamDto): Promise<TeamDocument> {
    const team = await this.findById(teamId);

    if (dto.name !== undefined) team.name = dto.name;
    if (dto.description !== undefined) team.description = dto.description;
    if (dto.minApprovals !== undefined) team.minApprovals = dto.minApprovals;
    if (dto.status !== undefined) team.status = dto.status;
    if (dto.notificationChannelId !== undefined)
      team.notificationChannelId = dto.notificationChannelId;
    if (dto.notificationChannelType !== undefined)
      team.notificationChannelType = dto.notificationChannelType;

    await team.save();
    return team;
  }

  async addToTeam(teamId: string, userId: string): Promise<TeamDocument> {
    const team = await this.findById(teamId);
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException(`User with id "${userId}" not found`);
    }

    if (user.role === 'experimenter') {
      if (team.memberIds.some((id) => id.toString() === userId)) {
        throw new BadRequestException('User is already in this team');
      }
      team.memberIds.push(new Types.ObjectId(userId));
      await team.save();
      user.teamId = team._id;
      await user.save();
      return team;
    }

    if (user.role === 'approver') {
      if (team.approverIds.some((id) => id.toString() === userId)) {
        throw new BadRequestException('User is already in this team');
      }
      team.approverIds.push(new Types.ObjectId(userId));
      await team.save();
      return team;
    }

    throw new BadRequestException(
      'Only experimenters and approvers can be added to a team',
    );
  }

  async removeFromTeam(teamId: string, userId: string): Promise<TeamDocument> {
    const team = await this.findById(teamId);
    const wasInMemberIds = team.memberIds.some(
      (id) => id.toString() === userId,
    );

    team.memberIds = team.memberIds.filter((id) => id.toString() !== userId);
    team.approverIds = team.approverIds.filter(
      (id) => id.toString() !== userId,
    );
    await team.save();

    if (wasInMemberIds) {
      const user = await this.userModel.findById(userId).exec();
      if (user) {
        user.teamId = undefined;
        await user.save();
      }
    }

    return team;
  }

  async findByMemberId(userId: string): Promise<TeamDocument | null> {
    return this.teamModel
      .findOne({
        memberIds: new Types.ObjectId(userId),
        status: 'active',
      })
      .exec();
  }
}
