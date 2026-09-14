import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, ClickHouseClient } from '@clickhouse/client';
import { EventRow } from './event-row.interface';

const DATABASE = 'ab_events';

const CREATE_DB_DDL = `CREATE DATABASE IF NOT EXISTS ${DATABASE}`;

const CREATE_TABLE_DDL = `
CREATE TABLE IF NOT EXISTS ${DATABASE}.events (
    event_id    String,
    decision_id String,
    event_type  String,
    timestamp   DateTime64(3),
    properties  String,
    created_at  DateTime64(3) DEFAULT now64(3),

    INDEX idx_decision decision_id TYPE bloom_filter GRANULARITY 4,
    INDEX idx_type event_type TYPE set(0) GRANULARITY 1
) ENGINE = ReplacingMergeTree(created_at)
ORDER BY (event_id)
PARTITION BY toYYYYMM(timestamp)
`;

@Injectable()
export class ClickHouseService implements OnModuleInit {
  private readonly logger = new Logger(ClickHouseService.name);
  private client: ClickHouseClient;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const url = this.config.get<string>('clickhouse.url');
    this.client = createClient({ url });

    await this.client.command({ query: CREATE_DB_DDL });
    await this.client.command({ query: CREATE_TABLE_DDL });
    this.logger.log('ClickHouse database and events table ready');
  }

  async ping(): Promise<boolean> {
    try {
      const result = await this.client.ping();
      return result.success;
    } catch {
      return false;
    }
  }

  async insertEvents(
    rows: Array<{
      event_id: string;
      decision_id: string;
      event_type: string;
      timestamp: string;
      properties: string;
    }>,
  ): Promise<void> {
    if (rows.length === 0) return;
    // Convert ISO-8601 "...T...Z" → ClickHouse DateTime64 "YYYY-MM-DD HH:MM:SS.mmm"
    // ClickHouse default parser does not accept the ISO 'T' separator and 'Z' timezone suffix.
    const safe = rows.map((r) => ({
      ...r,
      timestamp: new Date(r.timestamp)
        .toISOString()
        .replace('T', ' ')
        .replace('Z', ''),
      properties: r.properties.replace(/[\r\n]+/g, ' ').trim(),
    }));
    await this.client.insert({
      table: `${DATABASE}.events`,
      values: safe,
      format: 'JSONEachRow',
    });
  }

  async findEventIds(eventIds: string[]): Promise<Set<string>> {
    if (eventIds.length === 0) return new Set();
    const params = eventIds
      .map((id) => `'${id.replace(/'/g, "\\'")}'`)
      .join(',');
    const result = await this.client.query({
      query: `SELECT event_id FROM ${DATABASE}.events FINAL WHERE event_id IN (${params})`,
      format: 'JSONEachRow',
    });
    const rows = await result.json<{ event_id: string }>();
    return new Set(rows.map((r) => r.event_id));
  }

  async queryEvents(
    decisionIds: string[],
    from: Date,
    to: Date,
  ): Promise<EventRow[]> {
    if (decisionIds.length === 0) return [];
    const params = decisionIds
      .map((id) => `'${id.replace(/'/g, "\\'")}'`)
      .join(',');
    const result = await this.client.query({
      query: `
        SELECT event_id, decision_id, event_type, timestamp, properties
        FROM ${DATABASE}.events FINAL
        WHERE decision_id IN (${params})
          AND timestamp >= {from:DateTime64(3)}
          AND timestamp < {to:DateTime64(3)}
        ORDER BY timestamp ASC
      `,
      query_params: {
        from: from.toISOString().replace('T', ' ').replace('Z', ''),
        to: to.toISOString().replace('T', ' ').replace('Z', ''),
      },
      format: 'JSONEachRow',
    });
    const rows = await result.json<{
      event_id: string;
      decision_id: string;
      event_type: string;
      timestamp: string;
      properties: string;
    }>();
    return rows.map((r) => ({
      event_id: r.event_id,
      decision_id: r.decision_id,
      event_type: r.event_type,
      timestamp: new Date(r.timestamp),
      properties: this.parseProperties(r.properties),
    }));
  }

  async queryEventsByDecisionId(decisionId: string): Promise<EventRow[]> {
    const result = await this.client.query({
      query: `
        SELECT event_id, decision_id, event_type, timestamp, properties
        FROM ${DATABASE}.events FINAL
        WHERE decision_id = {decisionId:String}
        ORDER BY timestamp ASC
      `,
      query_params: { decisionId },
      format: 'JSONEachRow',
    });
    const rows = await result.json<{
      event_id: string;
      decision_id: string;
      event_type: string;
      timestamp: string;
      properties: string;
    }>();
    return rows.map((r) => ({
      event_id: r.event_id,
      decision_id: r.decision_id,
      event_type: r.event_type,
      timestamp: new Date(r.timestamp),
      properties: this.parseProperties(r.properties),
    }));
  }

  async countEventsByDecisionIds(
    decisionIds: string[],
  ): Promise<{ total: number; byType: Record<string, number> }> {
    if (decisionIds.length === 0) return { total: 0, byType: {} };
    const params = decisionIds
      .map((id) => `'${id.replace(/'/g, "\\'")}'`)
      .join(',');
    const result = await this.client.query({
      query: `
        SELECT event_type, count() AS cnt
        FROM ${DATABASE}.events FINAL
        WHERE decision_id IN (${params})
        GROUP BY event_type
      `,
      format: 'JSONEachRow',
    });
    const rows = await result.json<{ event_type: string; cnt: string }>();
    const byType: Record<string, number> = {};
    let total = 0;
    for (const row of rows) {
      const count = Number(row.cnt);
      byType[row.event_type] = count;
      total += count;
    }
    return { total, byType };
  }

  async deleteEventsByDecisionIdPrefix(prefix: string): Promise<void> {
    await this.client.command({
      query: `ALTER TABLE ${DATABASE}.events DELETE WHERE startsWith(decision_id, {prefix:String})`,
      query_params: { prefix },
    });
  }

  async countUnattributedEvents(
    decisionIds: string[],
    exposureRequiringTypes: string[],
  ): Promise<number> {
    if (decisionIds.length === 0 || exposureRequiringTypes.length === 0)
      return 0;

    const dParams = decisionIds
      .map((id) => `'${id.replace(/'/g, "\\'")}'`)
      .join(',');
    const tParams = exposureRequiringTypes
      .map((t) => `'${t.replace(/'/g, "\\'")}'`)
      .join(',');

    const result = await this.client.query({
      query: `
        SELECT count() AS cnt
        FROM (SELECT * FROM ${DATABASE}.events FINAL) AS e
        WHERE e.decision_id IN (${dParams})
          AND e.event_type IN (${tParams})
          AND NOT EXISTS (
            SELECT 1 FROM (SELECT * FROM ${DATABASE}.events FINAL) AS imp
            WHERE imp.decision_id = e.decision_id
              AND imp.event_type = 'impression'
              AND imp.timestamp <= e.timestamp
          )
      `,
      format: 'JSONEachRow',
    });
    const rows = await result.json<{ cnt: string }>();
    return rows.length > 0 ? Number(rows[0].cnt) : 0;
  }

  private parseProperties(raw: string): Record<string, unknown> {
    if (!raw || raw === '{}') return {};
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
}
