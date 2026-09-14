import { Token, TokenType } from './types/token.types';
import { TargetingNode, ComparisonNode, ComparisonOp } from './types/ast-nodes';
import { DslErrorCode } from './types/validation-error';

export class DslParserError extends Error {
  constructor(
    message: string,
    public readonly code: DslErrorCode,
    public readonly position: number,
    public readonly near?: string,
  ) {
    super(message);
    this.name = 'DslParserError';
  }
}

const OP_TOKEN_MAP: Partial<Record<TokenType, ComparisonOp>> = {
  [TokenType.EQ]: '==',
  [TokenType.NEQ]: '!=',
  [TokenType.GT]: '>',
  [TokenType.GTE]: '>=',
  [TokenType.LT]: '<',
  [TokenType.LTE]: '<=',
  [TokenType.IN]: 'IN',
  [TokenType.NOT_IN]: 'NOT IN',
};

export function parse(tokens: Token[]): TargetingNode {
  let pos = 0;

  function current(): Token {
    return tokens[pos] ?? { type: TokenType.EOF, value: '', position: -1 };
  }

  function advance(): Token {
    const tok = current();
    pos++;
    return tok;
  }

  function expect(type: TokenType): Token {
    const tok = current();
    if (tok.type !== type) {
      throw new DslParserError(
        `Expected ${type}, got ${tok.type} ('${tok.value}')`,
        DslErrorCode.UNEXPECTED_TOKEN,
        tok.position,
        tok.value,
      );
    }
    return advance();
  }

  // expression = or_expr
  function parseExpression(): TargetingNode {
    return parseOr();
  }

  // or_expr = and_expr ( "OR" and_expr )*
  function parseOr(): TargetingNode {
    let left = parseAnd();
    while (current().type === TokenType.OR) {
      advance();
      const right = parseAnd();
      if (left.type === 'or') {
        left.children.push(right);
      } else {
        left = { type: 'or', children: [left, right] };
      }
    }
    return left;
  }

  // and_expr = unary_expr ( "AND" unary_expr )*
  function parseAnd(): TargetingNode {
    let left = parseUnary();
    while (current().type === TokenType.AND) {
      advance();
      const right = parseUnary();
      if (left.type === 'and') {
        left.children.push(right);
      } else {
        left = { type: 'and', children: [left, right] };
      }
    }
    return left;
  }

  // unary_expr = "NOT" unary_expr | primary
  function parseUnary(): TargetingNode {
    if (current().type === TokenType.NOT) {
      advance();
      const child = parseUnary();
      return { type: 'not', child };
    }
    return parsePrimary();
  }

  // primary = "(" expression ")" | comparison
  function parsePrimary(): TargetingNode {
    if (current().type === TokenType.LPAREN) {
      advance();
      const expr = parseExpression();
      expect(TokenType.RPAREN);
      return expr;
    }
    return parseComparison();
  }

  // comparison = FIELD op value
  function parseComparison(): ComparisonNode {
    const fieldToken = current();
    if (fieldToken.type !== TokenType.FIELD) {
      throw new DslParserError(
        `Expected field name, got ${fieldToken.type} ('${fieldToken.value}')`,
        DslErrorCode.UNEXPECTED_TOKEN,
        fieldToken.position,
        fieldToken.value,
      );
    }
    advance();

    const opToken = current();
    const op = OP_TOKEN_MAP[opToken.type];
    if (!op) {
      throw new DslParserError(
        `Expected comparison operator, got '${opToken.value}'`,
        DslErrorCode.INVALID_OPERATOR,
        opToken.position,
        opToken.value,
      );
    }
    advance();

    const value = parseValue(op);
    return { type: 'comparison', field: fieldToken.value, op, value };
  }

  function parseValue(
    op: ComparisonOp,
  ): string | number | boolean | (string | number | boolean)[] {
    // IN / NOT IN expect an array
    if (op === 'IN' || op === 'NOT IN') {
      return parseArray();
    }
    return parseLiteral();
  }

  function parseLiteral(): string | number | boolean {
    const tok = current();
    if (tok.type === TokenType.STRING) {
      advance();
      return tok.value;
    }
    if (tok.type === TokenType.NUMBER) {
      advance();
      return parseFloat(tok.value);
    }
    if (tok.type === TokenType.BOOLEAN) {
      advance();
      return tok.value === 'true';
    }
    throw new DslParserError(
      `Expected value (string, number, or boolean), got '${tok.value}'`,
      DslErrorCode.INVALID_VALUE,
      tok.position,
      tok.value,
    );
  }

  function parseArray(): (string | number | boolean)[] {
    expect(TokenType.LBRACKET);
    const items: (string | number | boolean)[] = [];

    if (current().type === TokenType.RBRACKET) {
      throw new DslParserError(
        'Empty array in IN/NOT IN is not allowed',
        DslErrorCode.EMPTY_ARRAY,
        current().position,
        '[]',
      );
    }

    items.push(parseLiteral());
    while (current().type === TokenType.COMMA) {
      advance();
      items.push(parseLiteral());
    }
    expect(TokenType.RBRACKET);
    return items;
  }

  const ast = parseExpression();

  if (current().type !== TokenType.EOF) {
    const tok = current();
    throw new DslParserError(
      `Unexpected token after expression: '${tok.value}'`,
      DslErrorCode.UNEXPECTED_TOKEN,
      tok.position,
      tok.value,
    );
  }

  return ast;
}
