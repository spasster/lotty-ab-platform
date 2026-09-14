export const NotificationTriggers = {
  // Experiment lifecycle
  EXPERIMENT_CREATED: 'experiment.created',
  EXPERIMENT_REVIEW_REQUESTED: 'experiment.review_requested',
  EXPERIMENT_APPROVED: 'experiment.approved',
  EXPERIMENT_REJECTED: 'experiment.rejected',
  EXPERIMENT_STARTED: 'experiment.started',
  EXPERIMENT_PAUSED: 'experiment.paused',
  EXPERIMENT_RESUMED: 'experiment.resumed',
  EXPERIMENT_COMPLETED: 'experiment.completed',
  EXPERIMENT_ARCHIVED: 'experiment.archived',

  // Guardrails
  GUARDRAIL_TRIGGERED: 'guardrail.triggered',

  // Data quality
  DATA_QUALITY_ISSUE: 'data_quality.issue',
  TRAFFIC_IMBALANCE: 'traffic.imbalance',
  HIGH_REJECTION_RATE: 'events.high_rejection_rate',

  // Reminders
  EXPERIMENT_PAUSED_LONG: 'experiment.paused_long',
  INSUFFICIENT_DATA: 'experiment.insufficient_data',
} as const;

export type NotificationTrigger =
  (typeof NotificationTriggers)[keyof typeof NotificationTriggers];
