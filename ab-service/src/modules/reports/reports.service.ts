import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Decision,
  DecisionDocument,
} from '../decisions/schemas/decision.schema';
import {
  ExperimentVariant,
  ExperimentVariantDocument,
} from '../experiments/schemas/experiment-variant.schema';
import {
  ExperimentMetric,
  ExperimentMetricDocument,
} from '../experiments/schemas/experiment-metric.schema';
import { MetricsService } from '../metrics/metrics.service';
import { EventsService } from '../events/events.service';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { EventRow } from '../clickhouse/event-row.interface';
import type { MetricDocument } from '../metrics/schemas/metric.schema';

export interface ReportVariantRow {
  variantId: string;
  variantName: string;
  isControl?: boolean;
  metrics: Record<
    string,
    number | { value: number; isPrimary?: boolean; isGuardrail?: boolean }
  >;
}

export interface TrafficBalanceRow {
  variantId: string;
  variantName: string;
  expectedPercent: number;
  actualPercent: number;
  deviation: number;
  decisions: number;
}

export interface DataQualityInfo {
  totalEvents: number;
  attributedEvents: number;
  unattributedEvents: number;
  attributionRate: number;
  trafficBalance: TrafficBalanceRow[];
}

export interface ExperimentReport {
  experimentId: string;
  period: { from: Date; to: Date };
  variants: ReportVariantRow[];
  dataQuality: DataQualityInfo;
  segments?: Record<string, ReportVariantRow[]>;
}

export interface ReportExportMeta {
  experimentName: string;
  hypothesis: string;
  period: { from: Date; to: Date };
}

const IMPRESSION_EVENT_TYPE = 'impression';

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(Decision.name)
    private readonly decisionModel: Model<DecisionDocument>,
    @InjectModel(ExperimentVariant.name)
    private readonly variantModel: Model<ExperimentVariantDocument>,
    @InjectModel(ExperimentMetric.name)
    private readonly experimentMetricModel: Model<ExperimentMetricDocument>,
    private readonly metricsService: MetricsService,
    private readonly eventsService: EventsService,
    private readonly clickhouse: ClickHouseService,
  ) {}

  async generateReport(
    experimentId: string,
    fromDate: Date,
    toDate: Date,
    segmentBy?: string,
  ): Promise<ExperimentReport> {
    const expId = new Types.ObjectId(experimentId);

    const variants = await this.variantModel
      .find({ experimentId: expId })
      .exec();
    if (!variants.length) {
      throw new NotFoundException(
        `Experiment or variants not found for id "${experimentId}"`,
      );
    }

    const decisions = await this.decisionModel
      .find({
        experimentId: expId,
        source: 'experiment',
        createdAt: { $gte: fromDate, $lt: toDate },
      })
      .exec();

    const decisionIds = decisions.map((d) => d.decisionId);

    const allEvents = await this.clickhouse.queryEvents(
      decisionIds,
      fromDate,
      toDate,
    );

    const events = this.applyReadTimeAttribution(
      allEvents,
      await this.eventsService.getExposureRequiringTypes(),
    );

    const coreMetrics = await this.metricsService.getCoreMetrics();
    const experimentMetrics = await this.experimentMetricModel
      .find({ experimentId: expId })
      .exec();

    const variantRows = await this.buildVariantRows(
      variants,
      decisions,
      events,
      coreMetrics,
      experimentMetrics,
    );

    const dataQuality = this.computeDataQuality(
      allEvents,
      events,
      decisions,
      variants,
    );

    const result: ExperimentReport = {
      experimentId,
      period: { from: fromDate, to: toDate },
      variants: variantRows,
      dataQuality,
    };

    if (segmentBy) {
      result.segments = await this.buildSegments(
        segmentBy,
        variants,
        decisions,
        events,
        coreMetrics,
        experimentMetrics,
      );
    }

    return result;
  }

  private async buildVariantRows(
    variants: ExperimentVariantDocument[],
    decisions: DecisionDocument[],
    events: EventRow[],
    coreMetrics: MetricDocument[],
    experimentMetrics: ExperimentMetricDocument[],
  ): Promise<ReportVariantRow[]> {
    const rows: ReportVariantRow[] = [];
    for (const v of variants) {
      const variantDecisionIds = decisions
        .filter((d) => d.variantId?.toString() === v._id.toString())
        .map((d) => d.decisionId);
      const variantEvents = events.filter((e) =>
        variantDecisionIds.includes(e.decision_id),
      );

      const variantResult: ReportVariantRow = {
        variantId: v._id.toString(),
        variantName: v.name,
        isControl: v.isControl,
        metrics: {},
      };

      for (const coreMetric of coreMetrics) {
        const value = await this.calculateMetric(coreMetric, variantEvents);
        variantResult.metrics[coreMetric.key] = value;
      }

      for (const expMetric of experimentMetrics) {
        let metricDef: MetricDocument;
        try {
          metricDef = await this.metricsService.findByKey(expMetric.metricKey);
        } catch {
          continue;
        }
        const value = await this.calculateMetric(metricDef, variantEvents);
        variantResult.metrics[metricDef.key] = {
          value,
          isPrimary: expMetric.isPrimary,
          isGuardrail: expMetric.isGuardrail,
        };
      }

      rows.push(variantResult);
    }
    return rows;
  }

  private computeDataQuality(
    allEvents: EventRow[],
    attributedEvents: EventRow[],
    decisions: DecisionDocument[],
    variants: ExperimentVariantDocument[],
  ): DataQualityInfo {
    const totalEvents = allEvents.length;
    const attributed = attributedEvents.length;

    const totalWeight = variants.reduce((s, v) => s + v.weight, 0);
    const totalDecisions = decisions.length;

    const decisionsByVariant = new Map<string, number>();
    for (const d of decisions) {
      const vid = d.variantId?.toString() ?? '';
      decisionsByVariant.set(vid, (decisionsByVariant.get(vid) ?? 0) + 1);
    }

    const trafficBalance: TrafficBalanceRow[] = variants.map((v) => {
      const vid = v._id.toString();
      const count = decisionsByVariant.get(vid) ?? 0;
      const actualPercent =
        totalDecisions > 0 ? (count / totalDecisions) * 100 : 0;
      const expectedPercent =
        totalWeight > 0 ? (v.weight / totalWeight) * 100 : 0;
      return {
        variantId: vid,
        variantName: v.name,
        expectedPercent: Math.round(expectedPercent * 100) / 100,
        actualPercent: Math.round(actualPercent * 100) / 100,
        deviation:
          Math.round(Math.abs(actualPercent - expectedPercent) * 100) / 100,
        decisions: count,
      };
    });

    return {
      totalEvents,
      attributedEvents: attributed,
      unattributedEvents: totalEvents - attributed,
      attributionRate: totalEvents > 0 ? attributed / totalEvents : 1,
      trafficBalance,
    };
  }

  private async buildSegments(
    segmentBy: string,
    variants: ExperimentVariantDocument[],
    decisions: DecisionDocument[],
    events: EventRow[],
    coreMetrics: MetricDocument[],
    experimentMetrics: ExperimentMetricDocument[],
  ): Promise<Record<string, ReportVariantRow[]>> {
    const groups = new Map<string, EventRow[]>();
    for (const e of events) {
      const raw = e.properties?.[segmentBy];
      let key: string;
      if (raw === null || raw === undefined) {
        key = '(unknown)';
      } else if (typeof raw === 'object') {
        key = JSON.stringify(raw);
      } else if (
        typeof raw === 'string' ||
        typeof raw === 'number' ||
        typeof raw === 'boolean' ||
        typeof raw === 'bigint' ||
        typeof raw === 'symbol'
      ) {
        key = String(raw);
      } else {
        key = JSON.stringify(raw);
      }
      let arr = groups.get(key);
      if (!arr) {
        arr = [];
        groups.set(key, arr);
      }
      arr.push(e);
    }

    const segments: Record<string, ReportVariantRow[]> = {};
    for (const [segmentValue, segmentEvents] of groups) {
      segments[segmentValue] = await this.buildVariantRows(
        variants,
        decisions,
        segmentEvents,
        coreMetrics,
        experimentMetrics,
      );
    }
    return segments;
  }

  private formatMetricKey(key: string): string {
    const upper: Record<string, string> = {
      ctr: 'CTR',
      arpu: 'ARPU',
      ltv: 'LTV',
    };
    return key
      .split('_')
      .map(
        (w) => upper[w.toLowerCase()] ?? w.charAt(0).toUpperCase() + w.slice(1),
      )
      .join(' ');
  }

  reportToCsv(report: ExperimentReport, meta?: ReportExportMeta): string {
    const metricKeys = this.collectMetricKeys(report.variants);
    const hasSegments =
      report.segments != null && Object.keys(report.segments).length > 0;

    const headers = [
      'Variant',
      'Control',
      ...(hasSegments ? ['Segment'] : []),
      ...metricKeys.map((k) => this.formatMetricKey(k)),
    ];

    const rows: string[][] = [];

    const addVariantRows = (
      variantRows: ReportVariantRow[],
      segment?: string,
    ) => {
      for (const v of variantRows) {
        const row: string[] = [
          v.variantName,
          v.isControl ? 'Yes' : 'No',
          ...(hasSegments ? [segment ?? ''] : []),
        ];
        for (const mk of metricKeys) {
          const m = v.metrics[mk];
          row.push(
            typeof m === 'number'
              ? String(m)
              : m != null
                ? String(m.value)
                : '',
          );
        }
        rows.push(row);
      }
    };

    addVariantRows(report.variants, hasSegments ? '(all)' : undefined);

    if (report.segments) {
      for (const [seg, variantRows] of Object.entries(report.segments)) {
        addVariantRows(variantRows, seg);
      }
    }

    const escape = (v: string) =>
      v.includes(',') || v.includes('"') || v.includes('\n')
        ? `"${v.replace(/"/g, '""')}"`
        : v;

    const tableLines = [
      headers.map(escape).join(','),
      ...rows.map((r) => r.map(escape).join(',')),
    ];

    if (meta) {
      const fromStr = meta.period.from.toISOString().split('T')[0];
      const toStr = meta.period.to.toISOString().split('T')[0];
      const headerBlock = [
        [escape('Experiment'), escape(meta.experimentName)].join(','),
        [escape('Hypothesis'), escape(meta.hypothesis)].join(','),
        [escape('Period'), escape(`${fromStr} – ${toStr}`)].join(','),
        '',
      ];
      return [...headerBlock, ...tableLines].join('\n');
    }

    return tableLines.join('\n');
  }

  private collectMetricKeys(variants: ReportVariantRow[]): string[] {
    const keys = new Set<string>();
    for (const v of variants) {
      for (const k of Object.keys(v.metrics)) keys.add(k);
    }
    return Array.from(keys);
  }

  /**
   * Read-time attribution: include events that either don't require exposure,
   * or have a matching impression with the same decision_id and earlier timestamp.
   */
  private applyReadTimeAttribution(
    allEvents: EventRow[],
    exposureRequiringTypes: Set<string>,
  ): EventRow[] {
    const impressionsByDecision = new Map<string, Date>();
    for (const e of allEvents) {
      if (e.event_type === IMPRESSION_EVENT_TYPE) {
        const existing = impressionsByDecision.get(e.decision_id);
        if (!existing || e.timestamp < existing) {
          impressionsByDecision.set(e.decision_id, e.timestamp);
        }
      }
    }

    return allEvents.filter((e) => {
      if (!exposureRequiringTypes.has(e.event_type)) return true;
      const impressionTs = impressionsByDecision.get(e.decision_id);
      return impressionTs != null && impressionTs <= e.timestamp;
    });
  }

  async calculateMetric(
    metric: MetricDocument,
    events: EventRow[],
  ): Promise<number> {
    let numeratorEvents = metric.numeratorEvent
      ? events.filter((e) => e.event_type === metric.numeratorEvent)
      : [];
    let denominatorEvents =
      metric.denominatorEvent != null
        ? events.filter((e) => e.event_type === metric.denominatorEvent)
        : [];

    if (metric.eventFilter && Object.keys(metric.eventFilter).length > 0) {
      numeratorEvents = numeratorEvents.filter((e) =>
        this.matchEventFilter(e, metric.eventFilter),
      );
      denominatorEvents = denominatorEvents.filter((e) =>
        this.matchEventFilter(e, metric.eventFilter),
      );
    }

    switch (metric.aggregation) {
      case 'count':
        return numeratorEvents.length;
      case 'rate': {
        const num = numeratorEvents.length;
        const den = denominatorEvents.length;
        return den > 0 ? num / den : 0;
      }
      case 'sum': {
        const field = (metric.calculationConfig?.field as string) ?? 'value';
        return numeratorEvents.reduce((acc, e) => {
          const val = this.getNestedValue(
            e as unknown as Record<string, unknown>,
            field.includes('.') ? field : `properties.${field}`,
          );
          return acc + (typeof val === 'number' ? val : 0);
        }, 0);
      }
      case 'avg': {
        const field = (metric.calculationConfig?.field as string) ?? 'value';
        const relevant = numeratorEvents;
        if (relevant.length === 0) return 0;
        const sum = relevant.reduce((acc, e) => {
          const val = this.getNestedValue(
            e as unknown as Record<string, unknown>,
            field.includes('.') ? field : `properties.${field}`,
          );
          return acc + (typeof val === 'number' ? val : 0);
        }, 0);
        return sum / relevant.length;
      }
      case 'percentile': {
        const field =
          (metric.calculationConfig?.field as string) ?? 'properties.duration';
        const p = (metric.calculationConfig?.percentile as number) ?? 95;
        const sourceEvents = metric.numeratorEvent ? numeratorEvents : events;
        const values = sourceEvents
          .map((e) => {
            const v = this.getNestedValue(
              e as unknown as Record<string, unknown>,
              field.includes('.') ? field : `properties.${field}`,
            );
            return typeof v === 'number' ? v : 0;
          })
          .filter((n) => n > 0);
        if (values.length === 0) return 0;
        values.sort((a, b) => a - b);
        const idx = Math.ceil((p / 100) * values.length) - 1;
        return values[Math.max(0, idx)];
      }
      default:
        return 0;
    }
  }

  private matchEventFilter(
    event: EventRow,
    filter: Record<string, unknown> | null | undefined,
  ): boolean {
    if (!filter || Object.keys(filter).length === 0) return true;
    const eventObj = event as unknown as Record<string, unknown>;
    for (const [path, condition] of Object.entries(filter)) {
      const value = this.getNestedValue(eventObj, path);
      if (
        condition != null &&
        typeof condition === 'object' &&
        !Array.isArray(condition)
      ) {
        const op = condition as Record<string, unknown>;
        if ('$eq' in op && !this.compareValue(value, op.$eq, 'eq'))
          return false;
        if ('$gt' in op && !this.compareValue(value, op.$gt, 'gt'))
          return false;
        if ('$gte' in op && !this.compareValue(value, op.$gte, 'gte'))
          return false;
        if ('$lt' in op && !this.compareValue(value, op.$lt, 'lt'))
          return false;
        if ('$lte' in op && !this.compareValue(value, op.$lte, 'lte'))
          return false;
      } else {
        if (!this.compareValue(value, condition, 'eq')) return false;
      }
    }
    return true;
  }

  private compareValue(
    actual: unknown,
    expected: unknown,
    op: 'eq' | 'gt' | 'gte' | 'lt' | 'lte',
  ): boolean {
    if (op === 'eq') return actual === expected;
    const a = typeof actual === 'number' ? actual : Number(actual);
    const b = typeof expected === 'number' ? expected : Number(expected);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    switch (op) {
      case 'gt':
        return a > b;
      case 'gte':
        return a >= b;
      case 'lt':
        return a < b;
      case 'lte':
        return a <= b;
      default:
        return false;
    }
  }

  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    return path.split('.').reduce((current: unknown, key) => {
      if (current != null && typeof current === 'object' && key in current) {
        return (current as Record<string, unknown>)[key];
      }
      return undefined;
    }, obj);
  }
}
