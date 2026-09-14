export interface EventRow {
  event_id: string;
  decision_id: string;
  event_type: string;
  timestamp: Date;
  properties: Record<string, unknown>;
}
