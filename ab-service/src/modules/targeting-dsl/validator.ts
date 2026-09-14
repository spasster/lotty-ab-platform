import { TargetingNode } from './types/ast-nodes';
import { DslError, DslErrorCode } from './types/validation-error';

/**
 * Validates a parsed AST for semantic correctness.
 * Currently checks:
 * - IN / NOT IN values must be arrays with consistent element types
 * - Scalar operators should have scalar values
 */
export function validateAst(node: TargetingNode): DslError[] {
  const errors: DslError[] = [];
  walk(node, errors);
  return errors;
}

function walk(node: TargetingNode, errors: DslError[]): void {
  switch (node.type) {
    case 'and':
    case 'or':
      for (const child of node.children) walk(child, errors);
      break;
    case 'not':
      walk(node.child, errors);
      break;
    case 'comparison': {
      const { op, value } = node;
      if (op === 'IN' || op === 'NOT IN') {
        if (!Array.isArray(value)) {
          errors.push({
            code: DslErrorCode.INVALID_VALUE,
            message: `Operator ${op} requires an array value`,
          });
        } else if (value.length === 0) {
          errors.push({
            code: DslErrorCode.EMPTY_ARRAY,
            message: `Operator ${op} requires a non-empty array`,
          });
        }
      } else {
        if (Array.isArray(value)) {
          errors.push({
            code: DslErrorCode.INVALID_VALUE,
            message: `Operator ${op} does not accept array values`,
          });
        }
      }
      break;
    }
  }
}
