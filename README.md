# Lotty: A/B Testing Platform

Platform for feature flags and A/B experiments. A product asks which variant to show, sends events, and the platform computes metrics, builds reports and stops an experiment on its own when critical metrics degrade.

Built for the PROD 2026 olympiad final (the final case was Lotty). I wrote the backend and the infrastructure alone.

## Features

- **Feature flags:** key, type, default value. Switch behavior without a separate release for each variant.
- **Experiments:** variants, traffic shares, DSL targeting, deterministic variant assignment (one user always gets the same variant).
- **Decide API:** returns which variant to show, with stickiness and an enrollment record.
- **Events:** batches into ClickHouse, deduplication, attribution (a click or conversion without an impression is excluded from reports).
- **Reports:** metrics per variant, data quality, CSV export, segmentation.
- **Guardrails:** a cron job runs every minute. When a threshold is crossed it pauses the experiment or rolls back to control.
- **Roles and review:** admin / experimenter / approver / viewer, teams with an approval threshold.
- **User protection:** limit on concurrent experiments per user and a cooldown.
- **Learnings:** library of conclusions from finished experiments and similar cases.
- **Observability:** Prometheus and Grafana, Telegram and email notifications through a Bull queue.

Size: 70 HTTP methods, 17 controllers, 21 modules, about 12k lines of TypeScript. 281 unit tests and 41 e2e scenarios. The targeting DSL parser has 98% coverage, guardrails 93%, auth 97%, users 97%. The decide response is cached for 90 seconds.

## Tech stack

| Layer | Technologies |
|------|------------|
| Backend | NestJS, TypeScript, JWT, Swagger, Pino |
| Data | MongoDB (config and domain), ClickHouse (events) |
| Infrastructure | Redis + Bull, Prometheus, Grafana |
| Run | Docker Compose |
| Tests and load | Jest, k6 |

CI (`.gitlab-ci.yml`): lint, tests with coverage, build, e2e against real MongoDB, Redis and ClickHouse, image builds, smoke check after compose up.

## Getting started

Requires Docker and Docker Compose.

```bash
cp ab-service/.env.example ab-service/.env
docker compose up -d --build
curl http://localhost:3000/health
```

| Service | URL |
|--------|-----|
| API | http://localhost:3000 |
| Swagger | http://localhost:3000/api/docs |
| Grafana | http://localhost:3001 (`admin` / `admin`) |
| Prometheus | http://localhost:9090 |
| Mongo Express | http://localhost:8081 (`admin` / `admin`) |
| Learnings UI | http://localhost:3000/api/learnings/ui |

Demo data:

```bash
# get the JWT from POST /api/auth/login (account from .env: ADMIN_EMAIL / ADMIN_PASSWORD)
curl -X POST http://localhost:3000/api/demo/seed \
  -H "Authorization: Bearer <token>"
```

Stop: `docker compose down`. Stop and delete data: `docker compose down -v`.

Environment, logs and load testing (k6) are described in [`docs/runbook.md`](docs/runbook.md). Load test: 50 users for 30 seconds, target under 1% errors and p95 under 2 s. A quick post-deploy test checks health, ready, login, decide and events.

## Tests

From `ab-service/`:

```bash
npm test          # unit / integration
npm run test:cov  # coverage
npm run test:e2e  # e2e, needs MongoDB and ClickHouse
```

Step-by-step API scenarios: [`docs/demo/`](docs/demo/README.md).

## Documentation

- [`docs/README.md`](docs/README.md): product overview, roles, API, decide / events / reports / guardrails logic
- [`docs/architecture-c4.md`](docs/architecture-c4.md): C4 context, container and component diagrams
- [`docs/project-overview.md`](docs/project-overview.md): the task and the stack in brief
- [`docs/compliance-matrix.md`](docs/compliance-matrix.md): feature map, where each is implemented and how to check it

## Repository structure

```
├── ab-service/     # NestJS API, tests, Grafana / Prometheus config
├── docs/           # architecture, runbook, demo scenarios
├── load/           # k6 smoke / load
└── docker-compose.yml
```
