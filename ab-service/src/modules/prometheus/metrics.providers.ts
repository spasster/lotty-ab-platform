import {
  makeCounterProvider,
  makeHistogramProvider,
  makeGaugeProvider,
} from '@willsoto/nestjs-prometheus';

// --- Metric name constants (exported for @InjectMetric) ---

export const DECISIONS_TOTAL = 'ab_decisions_total';
export const EVENTS_TOTAL = 'ab_events_total';
export const GUARDRAIL_TRIGGERS_TOTAL = 'ab_guardrail_triggers_total';
export const PROTECTION_BLOCKED_TOTAL = 'ab_protection_blocked_total';
export const HTTP_REQUESTS_TOTAL = 'ab_http_requests_total';

export const DECIDE_DURATION = 'ab_decide_duration_seconds';
export const EVENT_BATCH_DURATION = 'ab_event_batch_duration_seconds';
export const HTTP_REQUEST_DURATION = 'ab_http_request_duration_seconds';

export const ATTRIBUTION_TOTAL = 'ab_attribution_total';

export const ACTIVE_EXPERIMENTS = 'ab_active_experiments';
export const USERS_ON_COOLDOWN = 'ab_users_on_cooldown';

// Per-experiment insight gauges (refreshed every 30s by GaugeCollectorService)
export const EXPERIMENT_DECISIONS_PER_VARIANT =
  'ab_experiment_decisions_per_variant';
export const EXPERIMENT_EVENTS_PER_TYPE = 'ab_experiment_events_per_type';
export const EXPERIMENT_ATTRIBUTION_RATE = 'ab_experiment_attribution_rate';
export const EXPERIMENT_TRAFFIC_SKEW = 'ab_experiment_traffic_skew';

// --- Providers ---

export const metricsProviders = [
  // Counters
  makeCounterProvider({
    name: DECISIONS_TOTAL,
    help: 'Total number of decisions made',
    labelNames: ['source', 'flagKey'],
  }),
  makeCounterProvider({
    name: EVENTS_TOTAL,
    help: 'Total events processed by status',
    labelNames: ['status'],
  }),
  makeCounterProvider({
    name: GUARDRAIL_TRIGGERS_TOTAL,
    help: 'Total guardrail trigger events',
    labelNames: ['action', 'metricKey'],
  }),
  makeCounterProvider({
    name: PROTECTION_BLOCKED_TOTAL,
    help: 'Total decisions blocked by user protection',
    labelNames: ['reason'],
  }),
  makeCounterProvider({
    name: HTTP_REQUESTS_TOTAL,
    help: 'Total HTTP requests',
    labelNames: ['method', 'path', 'status'],
  }),
  makeCounterProvider({
    name: ATTRIBUTION_TOTAL,
    help: 'Event attribution results from periodic data quality checks',
    labelNames: ['status'],
  }),

  // Histograms
  makeHistogramProvider({
    name: DECIDE_DURATION,
    help: 'Duration of /api/decide calls in seconds',
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2],
  }),
  makeHistogramProvider({
    name: EVENT_BATCH_DURATION,
    help: 'Duration of event batch processing in seconds',
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  }),
  makeHistogramProvider({
    name: HTTP_REQUEST_DURATION,
    help: 'Duration of HTTP requests in seconds',
    labelNames: ['method', 'path'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  }),

  // Gauges
  makeGaugeProvider({
    name: ACTIVE_EXPERIMENTS,
    help: 'Number of currently running experiments',
  }),
  makeGaugeProvider({
    name: USERS_ON_COOLDOWN,
    help: 'Number of users currently on cooldown',
  }),

  // Per-experiment insight gauges
  makeGaugeProvider({
    name: EXPERIMENT_DECISIONS_PER_VARIANT,
    help: 'Total decisions per variant for each running experiment',
    labelNames: ['experimentId', 'variantId', 'variantName', 'flagKey'],
  }),
  makeGaugeProvider({
    name: EXPERIMENT_EVENTS_PER_TYPE,
    help: 'Total events per event type for each running experiment',
    labelNames: ['experimentId', 'flagKey', 'event_type'],
  }),
  makeGaugeProvider({
    name: EXPERIMENT_ATTRIBUTION_RATE,
    help: 'Attribution rate (0-1) for each running experiment',
    labelNames: ['experimentId', 'flagKey'],
  }),
  makeGaugeProvider({
    name: EXPERIMENT_TRAFFIC_SKEW,
    help: 'Traffic deviation from expected split (%) per variant',
    labelNames: ['experimentId', 'variantId', 'flagKey'],
  }),
];
