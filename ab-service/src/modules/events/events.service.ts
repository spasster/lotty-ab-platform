import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Counter, Histogram } from 'prom-client';
import { EventType, EventTypeDocument } from './schemas/event-type.schema';
import { CreateEventDto } from './dto/create-event.dto';
import { CreateEventTypeDto } from './dto/create-event-type.dto';
import { UpdateEventTypeDto } from './dto/update-event-type.dto';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { EventRow } from '../clickhouse/event-row.interface';
import {
  EVENTS_TOTAL,
  EVENT_BATCH_DURATION,
} from '../prometheus/metrics.providers';

export interface BatchResult {
  accepted: number;
  duplicates: number;
  rejected: number;
  errors: Array<{ eventId: string; reason: string }>;
}

const SEED_EVENT_TYPES: Array<{
  key: string;
  name: string;
  description?: string;
  requiredFields: string[];
  requiresExposure: boolean;
}> = [
  {
    key: 'impression',
    name: 'Impression',
    description: 'Факт показа варианта',
    requiredFields: [],
    requiresExposure: false,
  },
  {
    key: 'click',
    name: 'Click',
    description: 'Клик по элементу',
    requiredFields: [],
    requiresExposure: true,
  },
  {
    key: 'purchase',
    name: 'Purchase',
    description: 'Покупка',
    requiredFields: ['amount', 'currency'],
    requiresExposure: true,
  },
  {
    key: 'error',
    name: 'Error',
    description: 'Ошибка',
    requiredFields: ['error_code'],
    requiresExposure: false,
  },
];

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    @InjectModel(EventType.name)
    private readonly eventTypeModel: Model<EventTypeDocument>,
    private readonly clickhouse: ClickHouseService,
    @InjectMetric(EVENTS_TOTAL)
    private readonly eventsTotal: Counter<string>,
    @InjectMetric(EVENT_BATCH_DURATION)
    private readonly eventBatchDuration: Histogram<string>,
  ) {}

  async createBatch(events: CreateEventDto[]): Promise<BatchResult> {
    this.logger.log(`Events batch received: ${events.length} events`);
    const stopTimer = this.eventBatchDuration.startTimer();
    const result: BatchResult = {
      accepted: 0,
      duplicates: 0,
      rejected: 0,
      errors: [],
    };

    const batchEventIds = events.map((e) => e.eventId);
    const existingIds = await this.clickhouse.findEventIds(batchEventIds);

    const rowsToInsert: Array<{
      event_id: string;
      decision_id: string;
      event_type: string;
      timestamp: string;
      properties: string;
    }> = [];

    for (const eventData of events) {
      if (existingIds.has(eventData.eventId)) {
        result.duplicates++;
        continue;
      }

      const eventType = await this.eventTypeModel
        .findOne({ key: eventData.eventType, status: 'active' })
        .exec();

      if (!eventType) {
        result.rejected++;
        result.errors.push({
          eventId: eventData.eventId,
          reason: `Unknown event type: ${eventData.eventType}`,
        });
        continue;
      }

      if (eventType.requiredFields?.length > 0) {
        const properties = eventData.properties ?? {};
        const missing = eventType.requiredFields.filter(
          (field) => !(field in properties),
        );
        if (missing.length > 0) {
          result.rejected++;
          result.errors.push({
            eventId: eventData.eventId,
            reason: `Missing required fields: ${missing.join(', ')}`,
          });
          continue;
        }
      }

      const ts = String(eventData.timestamp ?? '').trim();
      rowsToInsert.push({
        event_id: eventData.eventId,
        decision_id: eventData.decisionId,
        event_type: eventData.eventType,
        timestamp: new Date(ts || Date.now()).toISOString(),
        properties: JSON.stringify(eventData.properties ?? {}),
      });
      result.accepted++;
    }

    if (rowsToInsert.length > 0) {
      try {
        await this.clickhouse.insertEvents(rowsToInsert);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'ClickHouse insert failed';
        result.accepted = 0;
        result.rejected += rowsToInsert.length;
        for (const row of rowsToInsert) {
          result.errors.push({ eventId: row.event_id, reason: message });
        }
      }
    }

    stopTimer();
    this.eventsTotal.inc({ status: 'accepted' }, result.accepted);
    this.eventsTotal.inc({ status: 'rejected' }, result.rejected);
    this.eventsTotal.inc({ status: 'duplicate' }, result.duplicates);

    return result;
  }

  async seedEventTypes(): Promise<void> {
    for (const seed of SEED_EVENT_TYPES) {
      await this.eventTypeModel.updateOne(
        { key: seed.key },
        {
          $set: {
            key: seed.key,
            name: seed.name,
            description: seed.description ?? null,
            requiredFields: seed.requiredFields,
            requiresExposure: seed.requiresExposure,
            status: 'active',
          },
        },
        { upsert: true },
      );
    }
  }

  async findByDecisionId(decisionId: string): Promise<EventRow[]> {
    return this.clickhouse.queryEventsByDecisionId(decisionId);
  }

  // --- Event Type CRUD ---

  async createEventType(dto: CreateEventTypeDto): Promise<EventTypeDocument> {
    const existing = await this.eventTypeModel.findOne({ key: dto.key }).exec();
    if (existing) {
      throw new ConflictException(
        `Event type with key "${dto.key}" already exists`,
      );
    }

    return this.eventTypeModel.create({
      key: dto.key,
      name: dto.name,
      description: dto.description ?? null,
      requiredFields: dto.requiredFields ?? [],
      requiresExposure: dto.requiresExposure ?? false,
      status: 'active',
    });
  }

  async findAllEventTypes(status?: string): Promise<EventTypeDocument[]> {
    const filter: Record<string, unknown> = {};
    if (status === 'active' || status === 'archived') {
      filter.status = status;
    }
    return this.eventTypeModel.find(filter).sort({ key: 1 }).exec();
  }

  async findEventTypeByKey(key: string): Promise<EventTypeDocument> {
    const eventType = await this.eventTypeModel.findOne({ key }).exec();
    if (!eventType) {
      throw new NotFoundException(`Event type "${key}" not found`);
    }
    return eventType;
  }

  async updateEventType(
    key: string,
    dto: UpdateEventTypeDto,
  ): Promise<EventTypeDocument> {
    const eventType = await this.findEventTypeByKey(key);

    if (dto.name !== undefined) eventType.name = dto.name;
    if (dto.description !== undefined) eventType.description = dto.description;
    if (dto.requiredFields !== undefined)
      eventType.requiredFields = dto.requiredFields;
    if (dto.requiresExposure !== undefined)
      eventType.requiresExposure = dto.requiresExposure;

    await eventType.save();
    return eventType;
  }

  async archiveEventType(key: string): Promise<EventTypeDocument> {
    const eventType = await this.findEventTypeByKey(key);
    eventType.status = 'archived';
    await eventType.save();
    return eventType;
  }

  async getExposureRequiringTypes(): Promise<Set<string>> {
    const types = await this.eventTypeModel
      .find({ requiresExposure: true, status: 'active' })
      .exec();
    return new Set(types.map((t) => t.key));
  }
}
