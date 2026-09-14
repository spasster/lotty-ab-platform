import * as crypto from 'crypto';

const DEFAULT_SALT = 'variant';

/**
 * Детерминированный хеш для пары subject + эксперимент.
 * Один subjectId всегда даёт одно и то же число для данного experimentId.
 */
export function hashSubjectForExperiment(
  subjectId: string,
  experimentId: string,
  salt: string = DEFAULT_SALT,
): number {
  const str = `${subjectId}:${experimentId}:${salt}`;
  const hash = crypto.createHash('md5').update(str).digest();
  const big = hash.subarray(0, 8).readBigUInt64BE(0);
  const num = Number(big % 0x7fffffffffffffn);
  return num;
}

/**
 * Проверяет, попадает ли субъект в трафик эксперимента (по trafficAllocation).
 */
export function isInSegment(
  subjectId: string,
  experimentId: string,
  trafficAllocation: number,
): boolean {
  const hash = hashSubjectForExperiment(subjectId, experimentId);
  const bucket = hash % 100;
  return bucket < trafficAllocation;
}

/** Минимальный тип для варианта в assignVariant — нужен только weight. */
export interface VariantWithWeight {
  weight: number;
}

/**
 * Назначает вариант по детерминированному бакету (0–99).
 * Варианты задаются весами; бакет попадает в диапазон накопленных весов.
 */
export function assignVariant<T extends VariantWithWeight>(
  subjectId: string,
  experimentId: string,
  variants: T[],
): T {
  if (!variants.length) {
    throw new Error('assignVariant: variants array must not be empty');
  }
  const hash = hashSubjectForExperiment(subjectId, experimentId);
  const bucket = hash % 100;
  let acc = 0;
  for (const v of variants) {
    acc += v.weight;
    if (bucket < acc) return v;
  }
  return variants[0];
}
