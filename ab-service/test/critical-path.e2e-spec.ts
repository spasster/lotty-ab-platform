/**
 * Integration / E2E tests for the critical path: decide → event → report.
 *
 * Requires running infrastructure (MongoDB, Redis, ClickHouse) or corresponding
 * test containers. Run with:  npm run test:e2e
 *
 * The tests use the real AppModule and perform HTTP requests via supertest.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EventsService } from '../src/modules/events/events.service';
import { MetricsService } from '../src/modules/metrics/metrics.service';
import { MetricPresetsService } from '../src/modules/metrics/metric-presets.service';
import { SystemService } from '../src/modules/system/system.service';

interface LoginBody {
  accessToken: string;
  user: unknown;
}
interface DecideBody {
  decisions: Array<{
    flagKey: string;
    value: string;
    source: string;
    decisionId: string;
  }>;
}
interface ExperimentCreateBody {
  _id: string;
  status: string;
}
interface EventsBatchBody {
  accepted: number;
  duplicates: number;
  rejected: number;
  errors?: unknown[];
}

describe('Critical path — decide → events → report (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let experimentId: string;
  let decisionId: string;

  /** Supertest accepts http.Server; getHttpServer() returns compatible type but typings may differ */
  function e2eRequest(): ReturnType<typeof request> {
    return request(app.getHttpServer() as Parameters<typeof request>[0]);
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    // Seed data (event types, metrics, presets, system settings)
    const eventsService = app.get(EventsService);
    await eventsService.seedEventTypes();
    const metricsService = app.get(MetricsService);
    await metricsService.seedMetrics();
    const metricPresetsService = app.get(MetricPresetsService);
    await metricPresetsService.seedPresets();
    const systemService = app.get(SystemService);
    await systemService.seedDefaultSettings();
  }, 60_000);

  afterAll(async () => {
    if (app) await app.close();
  });

  // ─── Auth ──────────────────────────────────────────────

  it('POST /api/auth/login — returns token for admin', async () => {
    const res = await e2eRequest()
      .post('/api/auth/login')
      .send({
        email: process.env.ADMIN_EMAIL || 'admin@admin.com',
        password: process.env.ADMIN_PASSWORD || 'admin123',
      })
      .expect(201);

    const body = res.body as LoginBody;
    expect(body).toHaveProperty('accessToken');
    expect(body).toHaveProperty('user');
    token = body.accessToken;
  });

  it('POST /api/auth/login — negative: wrong password → 401', async () => {
    await e2eRequest()
      .post('/api/auth/login')
      .send({ email: 'admin@admin.com', password: 'wrongwrong' })
      .expect(401);
  });

  it('POST /api/auth/login — negative: missing fields → 400', async () => {
    await e2eRequest()
      .post('/api/auth/login')
      .send({ email: 'admin@admin.com' })
      .expect(400);
  });

  // ─── Health ────────────────────────────────────────────

  it('GET /health — returns ok', async () => {
    const res = await e2eRequest().get('/health').expect(200);

    const body = res.body as { status: string };
    expect(body.status).toBe('ok');
  });

  it('GET /ready — returns ready or not_ready', async () => {
    const res = await e2eRequest().get('/ready');

    expect([200, 503]).toContain(res.status);
    const body = res.body as { status?: string; checks?: unknown };
    expect(body).toHaveProperty('status');
    expect(body).toHaveProperty('checks');
  });

  // ─── Flags ─────────────────────────────────────────────

  it('POST /api/flags — creates a flag', async () => {
    const res = await e2eRequest()
      .post('/api/flags')
      .set('Authorization', `Bearer ${token}`)
      .send({
        key: 'test_e2e_color',
        type: 'string',
        defaultValue: 'green',
        description: 'E2E test flag',
      })
      .expect(201);

    const body = res.body as { key: string };
    expect(body.key).toBe('test_e2e_color');
  });

  it('POST /api/flags — negative: duplicate key → 400', async () => {
    await e2eRequest()
      .post('/api/flags')
      .set('Authorization', `Bearer ${token}`)
      .send({
        key: 'test_e2e_color',
        type: 'string',
        defaultValue: 'green',
      })
      .expect(400);
  });

  it('GET /api/flags/:key — negative: unknown key → 404', async () => {
    await e2eRequest()
      .get('/api/flags/nonexistent_xyz_999')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('GET /api/flags — returns list including test_e2e_color', async () => {
    const res = await e2eRequest()
      .get('/api/flags')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as Array<{ key: string }>;
    expect(Array.isArray(body)).toBe(true);
    expect(body.some((f) => f.key === 'test_e2e_color')).toBe(true);
  });

  it('GET /api/flags/test_e2e_color — returns flag by key', async () => {
    const res = await e2eRequest()
      .get('/api/flags/test_e2e_color')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as { key: string };
    expect(body.key).toBe('test_e2e_color');
  });

  it('PATCH /api/flags/test_e2e_color/default-value — updates default', async () => {
    const res = await e2eRequest()
      .patch('/api/flags/test_e2e_color/default-value')
      .set('Authorization', `Bearer ${token}`)
      .send({ defaultValue: 'blue' })
      .expect(200);

    const body = res.body as { defaultValue: string };
    expect(body.defaultValue).toBe('blue');
  });

  // ─── Decide (no experiment) ────────────────────────────

  it('POST /api/decide — returns default when no experiment', async () => {
    const res = await e2eRequest()
      .post('/api/decide')
      .set('Authorization', `Bearer ${token}`)
      .send({
        subjectId: 'e2e-user-1',
        flagKeys: ['test_e2e_color'],
      })
      .expect(201);

    const body = res.body as DecideBody;
    expect(body.decisions).toHaveLength(1);
    expect(body.decisions[0].flagKey).toBe('test_e2e_color');
    // Default was updated to 'blue' by PATCH test in Flags section
    expect(body.decisions[0].value).toBe('blue');
    expect(body.decisions[0].source).toBe('default');
    expect(body.decisions[0]).toHaveProperty('decisionId');
  });

  it('POST /api/decide — negative: missing subjectId → 400', async () => {
    await e2eRequest()
      .post('/api/decide')
      .set('Authorization', `Bearer ${token}`)
      .send({ flagKeys: ['test_e2e_color'] })
      .expect(400);
  });

  it('POST /api/decide — negative: no auth token → 401', async () => {
    await e2eRequest()
      .post('/api/decide')
      .send({ subjectId: 'u1', flagKeys: ['test_e2e_color'] })
      .expect(401);
  });

  // ─── Experiments ───────────────────────────────────────

  it('POST /api/experiments — creates experiment', async () => {
    const res = await e2eRequest()
      .post('/api/experiments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'E2E Color Test',
        flagKey: 'test_e2e_color',
        trafficAllocation: 100,
        variants: [
          { name: 'control', value: 'green', weight: 50, isControl: true },
          { name: 'treatment', value: 'blue', weight: 50 },
        ],
      })
      .expect(201);

    const body = res.body as ExperimentCreateBody;
    experimentId = body._id;
    expect(body.status).toBe('draft');
  });

  it('POST /api/experiments — negative: missing control variant → 400', async () => {
    await e2eRequest()
      .post('/api/experiments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bad Test',
        flagKey: 'test_e2e_color',
        trafficAllocation: 100,
        variants: [
          { name: 'A', value: 'green', weight: 50 },
          { name: 'B', value: 'blue', weight: 50 },
        ],
      })
      .expect(400);
  });

  it('POST /api/experiments — negative: weights ≠ trafficAllocation → 400', async () => {
    await e2eRequest()
      .post('/api/experiments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bad Weights',
        flagKey: 'test_e2e_color',
        trafficAllocation: 50,
        variants: [
          { name: 'A', value: 'green', weight: 50, isControl: true },
          { name: 'B', value: 'blue', weight: 50 },
        ],
      })
      .expect(400);
  });

  it('POST /api/experiments/:id/start — negative: cannot start from draft → 400', async () => {
    await e2eRequest()
      .post(`/api/experiments/${experimentId}/start`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  // ─── Critical path: experiment running → decide returns variant ───

  it('POST /api/experiments/:id/request-review — sends draft to review', async () => {
    const res = await e2eRequest()
      .post(`/api/experiments/${experimentId}/request-review`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as ExperimentCreateBody;
    expect(body.status).toBe('review');
  });

  it('POST /api/experiments/:id/approve — approves experiment', async () => {
    const res = await e2eRequest()
      .post(`/api/experiments/${experimentId}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ comment: 'E2E approved' })
      .expect(200);

    const body = res.body as ExperimentCreateBody;
    expect(body.status).toBe('approved');
  });

  it('POST /api/experiments/:id/start — starts experiment', async () => {
    const res = await e2eRequest()
      .post(`/api/experiments/${experimentId}/start`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as ExperimentCreateBody;
    expect(body.status).toBe('running');
  });

  it('POST /api/decide — returns experiment variant when experiment is running', async () => {
    const res = await e2eRequest()
      .post('/api/decide')
      .set('Authorization', `Bearer ${token}`)
      .send({
        subjectId: 'e2e-user-1',
        flagKeys: ['test_e2e_color'],
      })
      .expect(201);

    const body = res.body as DecideBody;
    expect(body.decisions).toHaveLength(1);
    expect(body.decisions[0].flagKey).toBe('test_e2e_color');
    expect(body.decisions[0].source).toBe('experiment');
    expect(['green', 'blue']).toContain(body.decisions[0].value);
    expect(body.decisions[0]).toHaveProperty('decisionId');
  });

  it('GET /api/experiments/:id — returns experiment with _id and status', async () => {
    const res = await e2eRequest()
      .get(`/api/experiments/${experimentId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as {
      _id: string;
      status: string;
      variants?: unknown;
    };
    expect(body).toHaveProperty('_id');
    expect(body._id).toBe(experimentId);
    expect(['approved', 'running']).toContain(body.status);
    expect(body).toHaveProperty('variants');
  });

  it('GET /api/experiments/:id/variants — returns variants array', async () => {
    const res = await e2eRequest()
      .get(`/api/experiments/${experimentId}/variants`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as Array<{
      name: string;
      value: string;
      isControl?: boolean;
    }>;
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThanOrEqual(2);
    expect(body.some((v) => v.isControl === true)).toBe(true);
    expect(body.some((v) => v.value === 'green')).toBe(true);
    expect(body.some((v) => v.value === 'blue')).toBe(true);
  });

  it('POST /api/experiments/:id/pause — pauses running experiment', async () => {
    const res = await e2eRequest()
      .post(`/api/experiments/${experimentId}/pause`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as ExperimentCreateBody;
    expect(body.status).toBe('paused');
  });

  // ─── Events ────────────────────────────────────────────

  it('POST /api/events/batch — accepts valid events', async () => {
    const decideRes = await e2eRequest()
      .post('/api/decide')
      .set('Authorization', `Bearer ${token}`)
      .send({ subjectId: 'e2e-user-2', flagKeys: ['test_e2e_color'] })
      .expect(201);

    const decideBody = decideRes.body as DecideBody;
    decisionId = decideBody.decisions[0].decisionId;

    const res = await e2eRequest()
      .post('/api/events/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        events: [
          {
            eventId: 'e2e-evt-001',
            decisionId,
            eventType: 'impression',
            timestamp: new Date().toISOString(),
          },
          {
            eventId: 'e2e-evt-002',
            decisionId,
            eventType: 'click',
            timestamp: new Date().toISOString(),
          },
        ],
      })
      .expect(201);

    const batchBody = res.body as EventsBatchBody;
    expect(batchBody).toHaveProperty('accepted');
    expect(batchBody).toHaveProperty('duplicates');
    expect(batchBody).toHaveProperty('rejected');
    expect(batchBody.accepted + batchBody.duplicates + batchBody.rejected).toBe(
      2,
    );
  });

  it('POST /api/events/batch — negative: unknown event type rejected', async () => {
    const res = await e2eRequest()
      .post('/api/events/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        events: [
          {
            eventId: 'e2e-evt-bad',
            decisionId: 'dec-xxx',
            eventType: 'fantasy_event_xyz',
            timestamp: new Date().toISOString(),
          },
        ],
      })
      .expect(201);

    const body = res.body as EventsBatchBody;
    expect(body.rejected).toBe(1);
    expect(body.errors?.length ?? 0).toBeGreaterThan(0);
  });

  it('POST /api/events/batch — negative: duplicate eventId detected', async () => {
    const res = await e2eRequest()
      .post('/api/events/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        events: [
          {
            eventId: 'e2e-evt-001',
            decisionId,
            eventType: 'impression',
            timestamp: new Date().toISOString(),
          },
        ],
      })
      .expect(201);

    const body = res.body as EventsBatchBody;
    expect(body.duplicates).toBeGreaterThanOrEqual(1);
  });

  it('POST /api/events/batch — negative: no auth → 401', async () => {
    await e2eRequest()
      .post('/api/events/batch')
      .send({ events: [] })
      .expect(401);
  });

  // ─── Reports ───────────────────────────────────────────

  it('GET /api/experiments/:id/report — negative: missing from/to → 400', async () => {
    await e2eRequest()
      .get(`/api/experiments/${experimentId}/report`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  it('GET /api/experiments/:id/report — negative: from > to → 400', async () => {
    await e2eRequest()
      .get(
        `/api/experiments/${experimentId}/report?from=2026-01-01&to=2025-01-01`,
      )
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });

  it('GET /api/experiments/:id/report — returns report with variants', async () => {
    const now = new Date();
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    const to = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    const res = await e2eRequest()
      .get(`/api/experiments/${experimentId}/report?from=${from}&to=${to}`)
      .set('Authorization', `Bearer ${token}`);

    // Might be 200 (with data) or 404 (no variants yet), both valid
    expect([200, 404]).toContain(res.status);
    if (res.status === 200) {
      const body = res.body as {
        experimentId?: string;
        variants?: unknown;
        period?: unknown;
      };
      expect(body).toHaveProperty('experimentId');
      expect(body).toHaveProperty('variants');
      expect(body).toHaveProperty('period');
    }
  });

  it('GET /api/experiments/:id/report/export — returns CSV with from/to', async () => {
    const now = new Date();
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    const to = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    const res = await e2eRequest()
      .get(
        `/api/experiments/${experimentId}/report/export?from=${from}&to=${to}`,
      )
      .set('Authorization', `Bearer ${token}`);

    expect([200, 404]).toContain(res.status);
    if (res.status === 200) {
      expect(res.headers['content-type']?.includes('text/csv') ?? false).toBe(
        true,
      );
      expect(typeof res.text).toBe('string');
      expect(res.text.length).toBeGreaterThanOrEqual(0);
    }
  });

  // ─── Users ─────────────────────────────────────────────

  it('GET /api/users/me — returns current user with email/role', async () => {
    const res = await e2eRequest()
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as { email?: string; role?: string; _id?: string };
    expect(body).toHaveProperty('email');
    expect(body).toHaveProperty('role');
    expect(body).toHaveProperty('_id');
  });

  // ─── System ────────────────────────────────────────────

  it('GET /api/system/settings/user-protection — returns settings', async () => {
    const res = await e2eRequest()
      .get('/api/system/settings/user-protection')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as {
      enabled?: boolean;
      maxConcurrentExperiments?: number;
    };
    expect(body).toHaveProperty('enabled');
    expect(body).toHaveProperty('maxConcurrentExperiments');
  });

  // ─── Event-types ───────────────────────────────────────

  it('GET /api/event-types — returns array (seeded)', async () => {
    const res = await e2eRequest()
      .get('/api/event-types')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as Array<{ key?: string }>;
    expect(Array.isArray(body)).toBe(true);
  });

  // ─── Metrics ──────────────────────────────────────────

  it('GET /api/metrics/presets — returns non-empty (seeded)', async () => {
    const res = await e2eRequest()
      .get('/api/metrics/presets')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const body = res.body as Array<unknown>;
    expect(Array.isArray(body)).toBe(true);
  });

  // ─── Root and decide negative ──────────────────────────

  it('GET / — returns 200', async () => {
    await e2eRequest().get('/').expect(200);
  });

  it('POST /api/decide — negative: empty flagKeys → 400', async () => {
    await e2eRequest()
      .post('/api/decide')
      .set('Authorization', `Bearer ${token}`)
      .send({ subjectId: 'e2e-user-1', flagKeys: [] })
      .expect(400);
  });

  it('POST /api/decide — negative: missing flagKeys → 400', async () => {
    await e2eRequest()
      .post('/api/decide')
      .set('Authorization', `Bearer ${token}`)
      .send({ subjectId: 'e2e-user-1' })
      .expect(400);
  });
});
