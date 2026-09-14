import { tokenize } from '../tokenizer';
import { parse, DslParserError } from '../parser';
import { TargetingNode } from '../types/ast-nodes';

function p(expr: string): TargetingNode {
  return parse(tokenize(expr));
}

describe('parser', () => {
  it('parses simple comparison', () => {
    const ast = p('country == "RU"');
    expect(ast).toEqual({
      type: 'comparison',
      field: 'country',
      op: '==',
      value: 'RU',
    });
  });

  it('parses numeric comparison', () => {
    const ast = p('age > 18');
    expect(ast).toEqual({
      type: 'comparison',
      field: 'age',
      op: '>',
      value: 18,
    });
  });

  it('parses boolean comparison', () => {
    const ast = p('active == true');
    expect(ast).toEqual({
      type: 'comparison',
      field: 'active',
      op: '==',
      value: true,
    });
  });

  it('parses IN with array', () => {
    const ast = p('country IN ["RU", "KZ"]');
    expect(ast).toEqual({
      type: 'comparison',
      field: 'country',
      op: 'IN',
      value: ['RU', 'KZ'],
    });
  });

  it('parses NOT IN with array', () => {
    const ast = p('country NOT IN ["US"]');
    expect(ast).toEqual({
      type: 'comparison',
      field: 'country',
      op: 'NOT IN',
      value: ['US'],
    });
  });

  it('parses AND', () => {
    const ast = p('country == "RU" AND platform == "ios"');
    expect(ast.type).toBe('and');
    if (ast.type === 'and') {
      expect(ast.children).toHaveLength(2);
    }
  });

  it('parses OR', () => {
    const ast = p('a == 1 OR b == 2');
    expect(ast.type).toBe('or');
  });

  it('parses NOT', () => {
    const ast = p('NOT active == false');
    expect(ast.type).toBe('not');
  });

  it('parses nested parentheses', () => {
    const ast = p(
      'country == "RU" AND (platform == "ios" OR platform == "android")',
    );
    expect(ast.type).toBe('and');
    if (ast.type === 'and') {
      expect(ast.children[1].type).toBe('or');
    }
  });

  it('respects operator precedence: AND binds tighter than OR', () => {
    const ast = p('a == 1 OR b == 2 AND c == 3');
    // Should parse as: a == 1 OR (b == 2 AND c == 3)
    expect(ast.type).toBe('or');
    if (ast.type === 'or') {
      expect(ast.children[0].type).toBe('comparison');
      expect(ast.children[1].type).toBe('and');
    }
  });

  it('parses chained AND', () => {
    const ast = p('a == 1 AND b == 2 AND c == 3');
    expect(ast.type).toBe('and');
    if (ast.type === 'and') {
      expect(ast.children).toHaveLength(3);
    }
  });

  it('parses dotted field names', () => {
    const ast = p('device.platform == "ios"');
    if (ast.type === 'comparison') {
      expect(ast.field).toBe('device.platform');
    }
  });

  it('parses complex expression from TZ example', () => {
    const ast = p(
      'country IN ["RU", "KZ"] AND appVersion >= "1.6.0" AND platform == "ios"',
    );
    expect(ast.type).toBe('and');
    if (ast.type === 'and') {
      expect(ast.children).toHaveLength(3);
    }
  });

  it('throws on missing operator', () => {
    expect(() => p('country "RU"')).toThrow(DslParserError);
  });

  it('throws on missing value', () => {
    expect(() => p('country ==')).toThrow(DslParserError);
  });

  it('throws on empty array', () => {
    expect(() => p('country IN []')).toThrow(DslParserError);
  });

  it('throws on trailing tokens', () => {
    expect(() => p('a == 1 b == 2')).toThrow(DslParserError);
  });
});
