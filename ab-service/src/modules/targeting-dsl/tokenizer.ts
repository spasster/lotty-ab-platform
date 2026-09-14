import { Token, TokenType } from './types/token.types';
import { DslErrorCode } from './types/validation-error';

export class DslTokenizerError extends Error {
  constructor(
    message: string,
    public readonly code: DslErrorCode,
    public readonly position: number,
    public readonly near?: string,
  ) {
    super(message);
    this.name = 'DslTokenizerError';
  }
}

const KEYWORDS: Record<string, TokenType> = {
  AND: TokenType.AND,
  OR: TokenType.OR,
  NOT: TokenType.NOT,
  IN: TokenType.IN,
  true: TokenType.BOOLEAN,
  false: TokenType.BOOLEAN,
};

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;

  while (pos < input.length) {
    // Skip whitespace
    if (/\s/.test(input[pos])) {
      pos++;
      continue;
    }

    // String literal (double quotes)
    if (input[pos] === '"') {
      const start = pos;
      pos++;
      let value = '';
      while (pos < input.length && input[pos] !== '"') {
        if (input[pos] === '\\' && pos + 1 < input.length) {
          pos++;
          value += input[pos];
        } else {
          value += input[pos];
        }
        pos++;
      }
      if (pos >= input.length) {
        throw new DslTokenizerError(
          'Unterminated string literal',
          DslErrorCode.UNTERMINATED_STRING,
          start,
          input.slice(start, start + 20),
        );
      }
      pos++; // closing quote
      tokens.push({ type: TokenType.STRING, value, position: start });
      continue;
    }

    // Operators: ==, !=, >=, >, <=, <
    if (input[pos] === '=' && input[pos + 1] === '=') {
      tokens.push({ type: TokenType.EQ, value: '==', position: pos });
      pos += 2;
      continue;
    }
    if (input[pos] === '!' && input[pos + 1] === '=') {
      tokens.push({ type: TokenType.NEQ, value: '!=', position: pos });
      pos += 2;
      continue;
    }
    if (input[pos] === '>' && input[pos + 1] === '=') {
      tokens.push({ type: TokenType.GTE, value: '>=', position: pos });
      pos += 2;
      continue;
    }
    if (input[pos] === '>') {
      tokens.push({ type: TokenType.GT, value: '>', position: pos });
      pos++;
      continue;
    }
    if (input[pos] === '<' && input[pos + 1] === '=') {
      tokens.push({ type: TokenType.LTE, value: '<=', position: pos });
      pos += 2;
      continue;
    }
    if (input[pos] === '<') {
      tokens.push({ type: TokenType.LT, value: '<', position: pos });
      pos++;
      continue;
    }

    // Delimiters
    if (input[pos] === '(') {
      tokens.push({ type: TokenType.LPAREN, value: '(', position: pos });
      pos++;
      continue;
    }
    if (input[pos] === ')') {
      tokens.push({ type: TokenType.RPAREN, value: ')', position: pos });
      pos++;
      continue;
    }
    if (input[pos] === '[') {
      tokens.push({ type: TokenType.LBRACKET, value: '[', position: pos });
      pos++;
      continue;
    }
    if (input[pos] === ']') {
      tokens.push({ type: TokenType.RBRACKET, value: ']', position: pos });
      pos++;
      continue;
    }
    if (input[pos] === ',') {
      tokens.push({ type: TokenType.COMMA, value: ',', position: pos });
      pos++;
      continue;
    }

    // Numbers (integers and decimals, including negative)
    if (
      /[0-9]/.test(input[pos]) ||
      (input[pos] === '-' &&
        pos + 1 < input.length &&
        /[0-9]/.test(input[pos + 1]))
    ) {
      const start = pos;
      if (input[pos] === '-') pos++;
      while (pos < input.length && /[0-9]/.test(input[pos])) pos++;
      if (pos < input.length && input[pos] === '.') {
        pos++;
        while (pos < input.length && /[0-9]/.test(input[pos])) pos++;
      }
      tokens.push({
        type: TokenType.NUMBER,
        value: input.slice(start, pos),
        position: start,
      });
      continue;
    }

    // Identifiers and keywords (field names, AND, OR, NOT, IN, true, false)
    if (/[a-zA-Z_]/.test(input[pos])) {
      const start = pos;
      while (pos < input.length && /[a-zA-Z0-9_.]/.test(input[pos])) pos++;
      const word = input.slice(start, pos);

      // Handle "NOT IN" as a two-word operator
      if (word === 'NOT') {
        const savedPos = pos;
        while (pos < input.length && /\s/.test(input[pos])) pos++;
        if (pos < input.length) {
          const nextStart = pos;
          if (/[a-zA-Z]/.test(input[pos])) {
            const ns = pos;
            while (pos < input.length && /[a-zA-Z]/.test(input[pos])) pos++;
            const nextWord = input.slice(ns, pos);
            if (nextWord === 'IN') {
              tokens.push({
                type: TokenType.NOT_IN,
                value: 'NOT IN',
                position: start,
              });
              continue;
            }
            // Not "NOT IN", backtrack
            pos = nextStart;
          }
        }
        pos = savedPos;
      }

      const keywordType = KEYWORDS[word];
      if (keywordType) {
        tokens.push({ type: keywordType, value: word, position: start });
      } else {
        tokens.push({ type: TokenType.FIELD, value: word, position: start });
      }
      continue;
    }

    throw new DslTokenizerError(
      `Unexpected character: '${input[pos]}'`,
      DslErrorCode.PARSE_ERROR,
      pos,
      input.slice(pos, pos + 10),
    );
  }

  tokens.push({ type: TokenType.EOF, value: '', position: pos });
  return tokens;
}
