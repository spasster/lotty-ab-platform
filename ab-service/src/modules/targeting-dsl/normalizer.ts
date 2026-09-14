import { TargetingNode } from './types/ast-nodes';

/**
 * Converts an AST back into a canonical string representation.
 * Ensures consistent formatting regardless of original whitespace / casing.
 */
export function normalize(node: TargetingNode): string {
  switch (node.type) {
    case 'and':
      return node.children.map((c) => wrapIfOr(c)).join(' AND ');
    case 'or':
      return node.children.map((c) => normalizeChild(c)).join(' OR ');
    case 'not':
      return `NOT ${wrapIfComplex(node.child)}`;
    case 'comparison': {
      const val = formatValue(node.value);
      return `${node.field} ${node.op} ${val}`;
    }
  }
}

function normalizeChild(node: TargetingNode): string {
  return normalize(node);
}

function wrapIfOr(node: TargetingNode): string {
  if (node.type === 'or') return `(${normalize(node)})`;
  return normalize(node);
}

function wrapIfComplex(node: TargetingNode): string {
  if (node.type === 'and' || node.type === 'or') return `(${normalize(node)})`;
  return normalize(node);
}

function formatValue(
  value: string | number | boolean | (string | number | boolean)[],
): string {
  if (Array.isArray(value)) {
    return `[${value.map(formatScalar).join(', ')}]`;
  }
  return formatScalar(value);
}

function formatScalar(value: string | number | boolean): string {
  if (typeof value === 'string') return `"${value}"`;
  return String(value);
}
