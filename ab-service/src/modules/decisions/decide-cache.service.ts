import { Injectable, Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { createHash } from 'crypto';
import type { DecisionResponse } from './interfaces/decision-response.interface';

export const DECIDE_CACHE_REDIS = 'DECIDE_CACHE_REDIS';

const CACHE_KEY_PREFIX = 'decide:';

function canonicalAttributes(attributes: Record<string, unknown>): string {
  if (!attributes || typeof attributes !== 'object') {
    return '{}';
  }
  const keys = Object.keys(attributes).sort();
  const canonical: Record<string, unknown> = {};
  for (const k of keys) {
    canonical[k] = attributes[k];
  }
  return JSON.stringify(canonical);
}

function attributesHash(attributes: Record<string, unknown>): string {
  const canonical = canonicalAttributes(attributes);
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

function buildKey(
  subjectId: string,
  flagKey: string,
  attributes: Record<string, unknown>,
): string {
  const hash = attributesHash(attributes ?? {});
  return `${CACHE_KEY_PREFIX}${subjectId}:${flagKey}:${hash}`;
}

function isValidCachedResponse(obj: unknown): obj is DecisionResponse {
  if (!obj || typeof obj !== 'object') return false;
  const o = obj as Record<string, unknown>;
  return (
    typeof o.flagKey === 'string' &&
    (typeof o.value === 'string' ||
      typeof o.value === 'number' ||
      typeof o.value === 'boolean') &&
    typeof o.decisionId === 'string' &&
    (o.source === 'default' || o.source === 'experiment')
  );
}

@Injectable()
export class DecideCacheService {
  private readonly logger = new Logger(DecideCacheService.name);

  constructor(
    @Inject(DECIDE_CACHE_REDIS)
    private readonly redis: Redis,
    private readonly config: ConfigService,
  ) {}

  get ttlSeconds(): number {
    return this.config.get<number>('decideCache.ttlSeconds', 90);
  }

  async get(
    subjectId: string,
    flagKey: string,
    attributes: Record<string, unknown>,
  ): Promise<DecisionResponse | null> {
    try {
      const key = buildKey(subjectId, flagKey, attributes ?? {});
      const raw = await this.redis.get(key);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!isValidCachedResponse(parsed)) return null;
      return parsed;
    } catch (err) {
      this.logger.warn(
        `Decide cache get error (subjectId=${subjectId}, flagKey=${flagKey}): ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  async set(
    subjectId: string,
    flagKey: string,
    attributes: Record<string, unknown>,
    response: DecisionResponse,
    ttlSeconds: number,
  ): Promise<void> {
    if (ttlSeconds <= 0) return;
    try {
      const key = buildKey(subjectId, flagKey, attributes ?? {});
      const value = JSON.stringify(response);
      await this.redis.setex(key, ttlSeconds, value);
    } catch (err) {
      this.logger.warn(
        `Decide cache set error (subjectId=${subjectId}, flagKey=${flagKey}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
