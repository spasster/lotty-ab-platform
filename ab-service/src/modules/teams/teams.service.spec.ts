import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { TeamsService } from './teams.service';
import { Team } from './schemas/team.schema';
import { User } from '../users/schemas/user.schema';

const teamId = new Types.ObjectId();
const userId = new Types.ObjectId();
const mockTeam = {
  _id: teamId,
  name: 'Test Team',
  description: 'Desc',
  approverIds: [],
  memberIds: [],
  minApprovals: 1,
  ownerId: new Types.ObjectId(),
  status: 'active',
  save: jest.fn().mockResolvedValue(true),
};

const mockUser = {
  _id: userId,
  role: 'experimenter',
  teamId: undefined,
  save: jest.fn().mockResolvedValue(true),
};

describe('TeamsService', () => {
  let service: TeamsService;
  let teamModel: {
    create: jest.Mock;
    findById: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let userModel: { findById: jest.Mock };

  beforeEach(async () => {
    teamModel = {
      create: jest.fn().mockResolvedValue({ ...mockTeam }),
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };
    userModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamsService,
        { provide: getModelToken(Team.name), useValue: teamModel },
        { provide: getModelToken(User.name), useValue: userModel },
      ],
    }).compile();

    service = module.get<TeamsService>(TeamsService);
  });

  describe('create', () => {
    it('creates team with correct fields', async () => {
      const dto = {
        name: 'New Team',
        description: 'New desc',
        approverIds: [userId.toString()],
        memberIds: [new Types.ObjectId().toString()],
        minApprovals: 2,
      };
      const created = { ...mockTeam, ...dto };
      teamModel.create.mockResolvedValue(created);

      const result = await service.create(dto, new Types.ObjectId().toString());

      expect(teamModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: dto.name,
          description: dto.description,
          minApprovals: 2,
          status: 'active',
        }),
      );
      expect(result).toEqual(created);
    });
  });

  describe('findById', () => {
    it('returns team when found', async () => {
      const team = { ...mockTeam };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });

      const result = await service.findById(teamId.toString());

      expect(result).toEqual(team);
    });

    it('throws BadRequestException for invalid ObjectId', async () => {
      await expect(service.findById('invalid-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException when team not found', async () => {
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(service.findById(teamId.toString())).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findAll', () => {
    it('returns teams sorted by createdAt desc', async () => {
      const teams = [{ ...mockTeam }];
      teamModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(teams),
        }),
      });

      const result = await service.findAll();

      expect(result).toEqual(teams);
    });
  });

  describe('update', () => {
    it('updates team fields and saves', async () => {
      const team = {
        ...mockTeam,
        name: 'Old',
        save: jest.fn().mockResolvedValue(true),
      };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });

      await service.update(teamId.toString(), { name: 'Updated' });

      expect(team.name).toBe('Updated');
      expect(team.save).toHaveBeenCalled();
    });
  });

  describe('addToTeam', () => {
    it('throws NotFoundException when user not found', async () => {
      const team = { ...mockTeam, save: jest.fn() };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.addToTeam(teamId.toString(), userId.toString()),
      ).rejects.toThrow(NotFoundException);
    });

    it('adds experimenter to memberIds and sets user teamId', async () => {
      const team = {
        ...mockTeam,
        memberIds: [],
        save: jest.fn().mockResolvedValue(true),
      };
      const user = {
        ...mockUser,
        role: 'experimenter',
        save: jest.fn().mockResolvedValue(true),
      };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      const result = await service.addToTeam(
        teamId.toString(),
        userId.toString(),
      );

      expect(team.memberIds).toHaveLength(1);
      expect(user.teamId).toEqual(teamId);
      expect(team.save).toHaveBeenCalled();
      expect(user.save).toHaveBeenCalled();
      expect(result).toEqual(team);
    });

    it('adds approver to approverIds', async () => {
      const team = {
        ...mockTeam,
        approverIds: [],
        save: jest.fn().mockResolvedValue(true),
      };
      const user = { ...mockUser, role: 'approver' };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await service.addToTeam(teamId.toString(), userId.toString());

      expect(team.approverIds).toHaveLength(1);
      expect(team.save).toHaveBeenCalled();
    });

    it('throws BadRequestException when experimenter already in team', async () => {
      const team = {
        ...mockTeam,
        memberIds: [userId],
        save: jest.fn(),
      };
      const user = { ...mockUser, role: 'experimenter' };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await expect(
        service.addToTeam(teamId.toString(), userId.toString()),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when role is not experimenter or approver', async () => {
      const team = { ...mockTeam, save: jest.fn() };
      const user = { ...mockUser, role: 'viewer' };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });

      await expect(
        service.addToTeam(teamId.toString(), userId.toString()),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('removeFromTeam', () => {
    it('removes user from memberIds and approverIds and clears user teamId', async () => {
      const team = {
        ...mockTeam,
        memberIds: [userId],
        approverIds: [],
        save: jest.fn().mockResolvedValue(true),
      };
      const user = { ...mockUser, teamId };
      teamModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });
      userModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(user),
      });
      user.save = jest.fn().mockResolvedValue(true);

      const result = await service.removeFromTeam(
        teamId.toString(),
        userId.toString(),
      );

      expect(team.memberIds).toHaveLength(0);
      expect(user.teamId).toBeUndefined();
      expect(team.save).toHaveBeenCalled();
      expect(user.save).toHaveBeenCalled();
      expect(result).toEqual(team);
    });
  });

  describe('findByMemberId', () => {
    it('returns team when member belongs to team', async () => {
      const team = { ...mockTeam };
      teamModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(team),
      });

      const result = await service.findByMemberId(userId.toString());

      expect(result).toEqual(team);
      expect(teamModel.findOne).toHaveBeenCalledWith({
        memberIds: userId,
        status: 'active',
      });
    });

    it('returns null when no team found', async () => {
      teamModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await service.findByMemberId(userId.toString());

      expect(result).toBeNull();
    });
  });
});
