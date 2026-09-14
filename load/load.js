import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const LOGIN_EMAIL = __ENV.LOGIN_EMAIL || 'admin@admin.com';
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || 'admin123456';
const FLAG_KEY = 'demo_button_color';

export const options = {
  vus: __ENV.VUS ? parseInt(__ENV.VUS, 10) : 50,
  duration: __ENV.DURATION || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
  },
};

function login() {
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  if (res.status !== 200 && res.status !== 201) return null;
  try {
    const body = JSON.parse(res.body);
    return body.accessToken || null;
  } catch {
    return null;
  }
}

export default function load() {
  const token = login();
  if (!token) {
    throw new Error('Login failed: no token');
  }

  const subjectId = `k6-load-${__VU}-${__ITER}`;
  const decideRes = http.post(
    `${BASE_URL}/api/decide`,
    JSON.stringify({
      subjectId,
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
  });
  if (!decideOk) return;

  let decisionId = null;
  try {
    const body = JSON.parse(decideRes.body);
    const decisions = body.decisions || body.results || (body.decisionId ? [body] : []);
    if (decisions.length > 0) decisionId = decisions[0].decisionId;
  } catch {}
  if (!decisionId) return;

  const now = new Date().toISOString();
  const eventsRes = http.post(
    `${BASE_URL}/api/events/batch`,
    JSON.stringify({
      events: [
        {
          eventId: `k6-load-evt-${__VU}-${__ITER}-${Date.now()}`,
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

  check(eventsRes, {
    'events batch status 200 or 201': (r) => r.status === 200 || r.status === 201,
  });
}
