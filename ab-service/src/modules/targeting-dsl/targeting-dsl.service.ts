import { Injectable } from '@nestjs/common';
import { tokenize, DslTokenizerError } from './tokenizer';
import { parse, DslParserError } from './parser';
import { evaluate, TargetingContext } from './evaluator';
import { validateAst } from './validator';
import { normalize } from './normalizer';
import { TargetingNode } from './types/ast-nodes';
import { ValidationResult, DslErrorCode } from './types/validation-error';

@Injectable()
export class TargetingDslService {
  /**
   * Parse expression string into AST.
   * Throws DslTokenizerError or DslParserError on invalid input.
   */
  parse(expression: string): TargetingNode {
    const tokens = tokenize(expression);
    return parse(tokens);
  }

  /**
   * Validate an expression: parse + semantic checks.
   * Never throws; returns structured result.
   */
  validate(expression: string): ValidationResult {
    if (!expression || !expression.trim()) {
      return {
        isValid: false,
        errors: [
          {
            code: DslErrorCode.EMPTY_EXPRESSION,
            message: 'Expression cannot be empty',
          },
        ],
      };
    }

    try {
      const ast = this.parse(expression);
      const semanticErrors = validateAst(ast);
      if (semanticErrors.length > 0) {
        return { isValid: false, errors: semanticErrors };
      }
      return {
        isValid: true,
        normalizedExpression: normalize(ast),
        errors: [],
      };
    } catch (err) {
      if (err instanceof DslTokenizerError || err instanceof DslParserError) {
        return {
          isValid: false,
          errors: [
            {
              code: err.code,
              message: err.message,
              position: err.position,
              near: err.near,
            },
          ],
        };
      }
      return {
        isValid: false,
        errors: [
          {
            code: DslErrorCode.PARSE_ERROR,
            message: (err as Error).message ?? 'Unknown parse error',
          },
        ],
      };
    }
  }

  /**
   * Evaluate an expression against a subject context.
   * Returns false on null/undefined expression (all users match when no rule).
   */
  evaluate(
    expression: string | null | undefined,
    context: TargetingContext,
  ): boolean {
    if (!expression) return true;
    const ast = this.parse(expression);
    return evaluate(ast, context);
  }

  /**
   * Normalize an expression to its canonical form.
   */
  normalize(expression: string): string {
    const ast = this.parse(expression);
    return normalize(ast);
  }
}
