import { tokenize, DslTokenizerError } from '../tokenizer';
import { TokenType } from '../types/token.types';

describe('tokenizer', () => {
  it('tokenizes a simple comparison', () => {
    const tokens = tokenize('country == "RU"');
    expect(tokens).toEqual([
      { type: TokenType.FIELD, value: 'country', position: 0 },
      { type: TokenType.EQ, value: '==', position: 8 },
      { type: TokenType.STRING, value: 'RU', position: 11 },
      { type: TokenType.EOF, value: '', position: 15 },
    ]);
  });

  it('tokenizes numeric comparison', () => {
    const tokens = tokenize('age > 18');
    expect(tokens[0]).toEqual({
      type: TokenType.FIELD,
      value: 'age',
      position: 0,
    });
    expect(tokens[1]).toEqual({ type: TokenType.GT, value: '>', position: 4 });
    expect(tokens[2]).toEqual({
      type: TokenType.NUMBER,
      value: '18',
      position: 6,
    });
  });

  it('tokenizes boolean values', () => {
    const tokens = tokenize('active == true');
    expect(tokens[2]).toEqual({
      type: TokenType.BOOLEAN,
      value: 'true',
      position: 10,
    });
  });

  it('tokenizes AND / OR / NOT', () => {
    const tokens = tokenize('a == 1 AND b == 2 OR NOT c == 3');
    const types = tokens.map((t) => t.type);
    expect(types).toContain(TokenType.AND);
    expect(types).toContain(TokenType.OR);
    expect(types).toContain(TokenType.NOT);
  });

  it('tokenizes NOT IN as single token', () => {
    const tokens = tokenize('country NOT IN ["US", "CA"]');
    expect(tokens[1]).toEqual({
      type: TokenType.NOT_IN,
      value: 'NOT IN',
      position: 8,
    });
  });

  it('tokenizes IN with array', () => {
    const tokens = tokenize('country IN ["RU", "KZ"]');
    expect(tokens[1]).toEqual({ type: TokenType.IN, value: 'IN', position: 8 });
    expect(tokens[2].type).toBe(TokenType.LBRACKET);
    expect(tokens[3]).toEqual({
      type: TokenType.STRING,
      value: 'RU',
      position: 12,
    });
    expect(tokens[4].type).toBe(TokenType.COMMA);
    expect(tokens[5]).toEqual({
      type: TokenType.STRING,
      value: 'KZ',
      position: 18,
    });
    expect(tokens[6].type).toBe(TokenType.RBRACKET);
  });

  it('tokenizes parentheses', () => {
    const tokens = tokenize('(a == 1)');
    expect(tokens[0].type).toBe(TokenType.LPAREN);
    expect(tokens[4].type).toBe(TokenType.RPAREN);
  });

  it('tokenizes dotted field names', () => {
    const tokens = tokenize('device.platform == "ios"');
    expect(tokens[0]).toEqual({
      type: TokenType.FIELD,
      value: 'device.platform',
      position: 0,
    });
  });

  it('tokenizes all comparison operators', () => {
    const ops = ['==', '!=', '>', '>=', '<', '<='];
    for (const op of ops) {
      const tokens = tokenize(`x ${op} 1`);
      expect(tokens[1].value).toBe(op);
    }
  });

  it('tokenizes negative numbers', () => {
    const tokens = tokenize('temp > -5');
    expect(tokens[2]).toEqual({
      type: TokenType.NUMBER,
      value: '-5',
      position: 7,
    });
  });

  it('tokenizes decimal numbers', () => {
    const tokens = tokenize('score >= 3.14');
    expect(tokens[2]).toEqual({
      type: TokenType.NUMBER,
      value: '3.14',
      position: 9,
    });
  });

  it('throws on unterminated string', () => {
    expect(() => tokenize('x == "hello')).toThrow(DslTokenizerError);
  });

  it('throws on unexpected character', () => {
    expect(() => tokenize('x == @foo')).toThrow(DslTokenizerError);
  });
});
