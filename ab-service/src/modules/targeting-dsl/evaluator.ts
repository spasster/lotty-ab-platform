import { TargetingNode } from './types/ast-nodes';
import type { ComparisonOp } from './types/ast-nodes';

export type TargetingContext = Record<string, unknown>;

/** TZ 2.7: date(YYYY-MM-DD) — строка в формате даты для сравнений как дата */
const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isDateString(x: unknown): x is string {
  return typeof x === 'string' && DATE_STRING_REGEX.test(x);
}

function compareDates(a: string, b: string, op: ComparisonOp): boolean {
  const t1 = new Date(a).getTime();
  const t2 = new Date(b).getTime();
  switch (op) {
    case '==':
      return t1 === t2;
    case '!=':
      return t1 !== t2;
    case '>':
      return t1 > t2;
    case '>=':
      return t1 >= t2;
    case '<':
      return t1 < t2;
    case '<=':
      return t1 <= t2;
    default:
      return false;
  }
}

function equalsForComparison(actual: unknown, value: unknown): boolean {
  if (isDateString(actual) && isDateString(value)) {
    return new Date(actual).getTime() === new Date(value).getTime();
  }
  return actual === value;
}

/**
 * Resolves a dotted field path against a context object.
 * E.g. "device.platform" looks up context.device.platform.
 */
function resolveField(
  context: TargetingContext,
  field: string,
): { found: boolean; value: unknown } {
  const parts = field.split('.');
  let current: unknown = context;

  for (const part of parts) {
    if (current == null || typeof current !== 'object') {
      return { found: false, value: undefined };
    }
    if (!(part in (current as Record<string, unknown>))) {
      return { found: false, value: undefined };
    }
    current = (current as Record<string, unknown>)[part];
  }

  return { found: true, value: current };
}

/**
 * Evaluates a parsed AST against a subject context.
 * Missing attributes always evaluate to false (per TZ requirement).
 * TZ 2.7: string/number/bool/date(YYYY-MM-DD) — даты в формате YYYY-MM-DD сравниваются как тип date.
 */
export function evaluate(
  node: TargetingNode,
  context: TargetingContext,
): boolean {
  switch (node.type) {
    case 'and':
      return node.children.every((child) => evaluate(child, context));
    case 'or':
      return node.children.some((child) => evaluate(child, context));
    case 'not':
      return !evaluate(node.child, context);
    case 'comparison': {
      const { field, op, value } = node;
      const resolved = resolveField(context, field);
      if (!resolved.found) return false;
      const actual = resolved.value;

      if (op === 'IN' || op === 'NOT IN') {
        if (!Array.isArray(value)) return false;
        const included = value.some((v) => equalsForComparison(actual, v));
        return op === 'IN' ? included : !included;
      }

      const bothDates = isDateString(actual) && isDateString(value);
      if (bothDates) {
        return compareDates(actual, value, op);
      }

      switch (op) {
        case '==':
          return actual === value;
        case '!=':
          return actual !== value;
        case '>':
          return (actual as number) > (value as number);
        case '>=':
          return (actual as number) >= (value as number);
        case '<':
          return (actual as number) < (value as number);
        case '<=':
          return (actual as number) <= (value as number);
        default:
          return false;
      }
    }
  }
}
