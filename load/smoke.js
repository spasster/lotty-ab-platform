import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const LOGIN_EMAIL = __ENV.LOGIN_EMAIL || 'admin@admin.com';
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || 'admin123456';
const FLAG_KEY = 'demo_button_color';

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    http_req_failed: ['rate<0.01'],
  },
};

export default function smoke() {
  // 1. GET /health
  const healthRes = http.get(`${BASE_URL}/health`);
  const healthOk = check(healthRes, {
    'health status 200': (r) => r.status === 200,
    'health body status ok': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.status === 'ok';
      } catch {
        return false;
      }
    },
  });
  if (!healthOk) throw new Error('Health check failed');

  // 2. GET /ready
  const readyRes = http.get(`${BASE_URL}/ready`);
  const readyOk = check(readyRes, {
    'ready status 200': (r) => r.status === 200,
    'ready body status ready': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.status === 'ready';
      } catch {
        return false;
      }
    },
  });
  if (!readyOk) throw new Error('Ready check failed');

  // 3. POST /api/auth/login
  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  const loginOk = check(loginRes, {
    'login status 200 or 201': (r) => r.status === 200 || r.status === 201,
    'login has accessToken': (r) => {
      try {
        const body = JSON.parse(r.body);
        return !!body.accessToken;
      } catch {
        return false;
      }
    },
  });
  if (!loginOk) throw new Error('Login failed');

  const loginBody = JSON.parse(loginRes.body);
  const token = loginBody.accessToken;

  // 4. POST /api/decide
  const decideRes = http.post(
    `${BASE_URL}/api/decide`,
    JSON.stringify({
      subjectId: 'k6-smoke-1',
      flagKeys: [FLAG_KEY],
      attributes: {},
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    }
  );
  const decideOk = check(decideRes, {
    'decide status 200 or 201': (r) => r.status === 200 || r.status === 201,
    'decide has decisions': (r) => {
      try {
        const body = JSON.parse(r.body);
        const decisions = body.decisions || body.results || (body.decisionId ? [body] : []);
        return Array.isArray(decisions) && decisions.length > 0;
      } catch {
        return false;
      }
    },
  });
  if (!decideOk) throw new Error('Decide failed');

  const decideBody = JSON.parse(decideRes.body);
  const decisions = decideBody.decisions || decideBody.results || (decideBody.decisionId ? [decideBody] : []);
  const decisionId = decisions[0].decisionId;

  // 5. POST /api/events/batch
  const now = new Date().toISOString();
  const eventsRes = http.post(
    `${BASE_URL}/api/events/batch`,
    JSON.stringify({
      events: [
        {
          eventId: `k6-smoke-evt-${Date.now()}`,
          decisionId,
          eventType: 'impression',
          timestamp: now,
          properties: {},
        },
      ],
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    }
  );
  const eventsOk = check(eventsRes, {
    'events batch status 200 or 201': (r) => r.status === 200 || r.status === 201,
    'events batch has accepted': (r) => {
      try {
        const body = JSON.parse(r.body);
        return typeof body.accepted === 'number';
      } catch {
        return false;
      }
    },
  });
  if (!eventsOk) throw new Error('Events batch failed');
}
