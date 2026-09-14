import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Response } from 'express';
import { HealthController } from './health.controller';
import { ClickHouseService } from '../clickhouse/clickhouse.service';

describe('HealthController', () => {
  let controller: HealthController;
  let mockConnection: { readyState: number };
  let clickhouse: { ping: jest.Mock };

  beforeEach(async () => {
    mockConnection = { readyState: 1 };
    clickhouse = { ping: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: getConnectionToken(), useValue: mockConnection },
        { provide: ClickHouseService, useValue: clickhouse },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  describe('GET /health — liveness', () => {
    it('returns status ok and a timestamp', () => {
      const result = controller.health();

      expect(result.status).toBe('ok');
      expect(result).toHaveProperty('timestamp');
      expect(new Date(result.timestamp).getTime()).not.toBeNaN();
    });
  });

  describe('GET /ready — readiness (all healthy)', () => {
    it('returns ready when MongoDB and ClickHouse are available', async () => {
      mockConnection.readyState = 1;
      clickhouse.ping.mockResolvedValue(true);

      const mockRes: Pick<Response, 'status'> & { status: jest.Mock } = {
        status: jest.fn(),
      };
      const result = await controller.ready(mockRes as Response);

      expect(result.status).toBe('ready');
      expect(result.checks.database).toBe(true);
      expect(result.checks.clickhouse).toBe(true);
      expect(result.checks).toHaveProperty('uptime');
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe('GET /ready — negative: DB down', () => {
    it('returns not_ready with 503 when MongoDB is disconnected', async () => {
      mockConnection.readyState = 0;
      clickhouse.ping.mockResolvedValue(true);

      const mockRes: Pick<Response, 'status'> & { status: jest.Mock } = {
        status: jest.fn(),
      };
      const result = await controller.ready(mockRes as Response);

      expect(result.status).toBe('not_ready');
      expect(result.checks.database).toBe(false);
      expect(mockRes.status).toHaveBeenCalledWith(503);
    });
  });

  describe('GET /ready — negative: ClickHouse down', () => {
    it('returns not_ready with 503 when ClickHouse is unavailable', async () => {
      mockConnection.readyState = 1;
      clickhouse.ping.mockResolvedValue(false);

      const mockRes: Pick<Response, 'status'> & { status: jest.Mock } = {
        status: jest.fn(),
      };
      const result = await controller.ready(mockRes as Response);

      expect(result.status).toBe('not_ready');
      expect(result.checks.clickhouse).toBe(false);
      expect(mockRes.status).toHaveBeenCalledWith(503);
    });
  });
});
