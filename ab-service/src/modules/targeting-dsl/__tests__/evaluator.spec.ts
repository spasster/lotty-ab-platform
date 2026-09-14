import { tokenize } from '../tokenizer';
import { parse } from '../parser';
import { evaluate } from '../evaluator';
import { TargetingNode } from '../types/ast-nodes';

function eval_(expr: string, ctx: Record<string, unknown>): boolean {
  const ast: TargetingNode = parse(tokenize(expr));
  return evaluate(ast, ctx);
}

describe('evaluator', () => {
  it('== with matching string', () => {
    expect(eval_('country == "RU"', { country: 'RU' })).toBe(true);
  });

  it('== with non-matching string', () => {
    expect(eval_('country == "RU"', { country: 'US' })).toBe(false);
  });

  it('!= operator', () => {
    expect(eval_('country != "US"', { country: 'RU' })).toBe(true);
    expect(eval_('country != "US"', { country: 'US' })).toBe(false);
  });

  it('> operator', () => {
    expect(eval_('age > 18', { age: 25 })).toBe(true);
    expect(eval_('age > 18', { age: 18 })).toBe(false);
  });

  it('>= operator', () => {
    expect(eval_('age >= 18', { age: 18 })).toBe(true);
    expect(eval_('age >= 18', { age: 17 })).toBe(false);
  });

  it('< operator', () => {
    expect(eval_('age < 18', { age: 10 })).toBe(true);
    expect(eval_('age < 18', { age: 18 })).toBe(false);
  });

  it('<= operator', () => {
    expect(eval_('age <= 18', { age: 18 })).toBe(true);
    expect(eval_('age <= 18', { age: 19 })).toBe(false);
  });

  it('IN operator', () => {
    expect(eval_('country IN ["RU", "KZ"]', { country: 'RU' })).toBe(true);
    expect(eval_('country IN ["RU", "KZ"]', { country: 'US' })).toBe(false);
  });

  it('NOT IN operator', () => {
    expect(eval_('country NOT IN ["US", "CA"]', { country: 'RU' })).toBe(true);
    expect(eval_('country NOT IN ["US", "CA"]', { country: 'US' })).toBe(false);
  });

  it('boolean comparison', () => {
    expect(eval_('active == true', { active: true })).toBe(true);
    expect(eval_('active == true', { active: false })).toBe(false);
  });

  it('AND logic', () => {
    const expr = 'country == "RU" AND platform == "ios"';
    expect(eval_(expr, { country: 'RU', platform: 'ios' })).toBe(true);
    expect(eval_(expr, { country: 'RU', platform: 'android' })).toBe(false);
  });

  it('OR logic', () => {
    const expr = 'platform == "ios" OR platform == "android"';
    expect(eval_(expr, { platform: 'ios' })).toBe(true);
    expect(eval_(expr, { platform: 'android' })).toBe(true);
    expect(eval_(expr, { platform: 'web' })).toBe(false);
  });

  it('NOT logic', () => {
    expect(eval_('NOT country == "US"', { country: 'RU' })).toBe(true);
    expect(eval_('NOT country == "US"', { country: 'US' })).toBe(false);
  });

  it('complex nested expression', () => {
    const expr =
      'country IN ["RU", "KZ"] AND (platform == "ios" OR platform == "android")';
    expect(eval_(expr, { country: 'RU', platform: 'ios' })).toBe(true);
    expect(eval_(expr, { country: 'KZ', platform: 'android' })).toBe(true);
    expect(eval_(expr, { country: 'RU', platform: 'web' })).toBe(false);
    expect(eval_(expr, { country: 'US', platform: 'ios' })).toBe(false);
  });

  it('missing attribute returns false', () => {
    expect(eval_('country == "RU"', {})).toBe(false);
    expect(eval_('age > 18', {})).toBe(false);
  });

  it('dotted field resolution', () => {
    expect(
      eval_('device.platform == "ios"', { device: { platform: 'ios' } }),
    ).toBe(true);
    expect(
      eval_('device.platform == "ios"', { device: { platform: 'android' } }),
    ).toBe(false);
    expect(eval_('device.platform == "ios"', {})).toBe(false);
  });

  it('TZ example: country IN + version + platform', () => {
    const expr =
      'country IN ["RU", "KZ"] AND appVersion >= "1.6.0" AND platform == "ios"';
    expect(
      eval_(expr, { country: 'RU', appVersion: '1.6.0', platform: 'ios' }),
    ).toBe(true);
    expect(
      eval_(expr, { country: 'RU', appVersion: '1.5.0', platform: 'ios' }),
    ).toBe(false);
    expect(
      eval_(expr, { country: 'US', appVersion: '2.0.0', platform: 'ios' }),
    ).toBe(false);
  });

  describe('date type (TZ 2.7: date YYYY-MM-DD)', () => {
    it('compares dates as date type for == and !=', () => {
      expect(
        eval_('registeredAt == "2024-01-15"', { registeredAt: '2024-01-15' }),
      ).toBe(true);
      expect(
        eval_('registeredAt == "2024-01-15"', { registeredAt: '2024-06-01' }),
      ).toBe(false);
      expect(
        eval_('registeredAt != "2024-01-15"', { registeredAt: '2024-06-01' }),
      ).toBe(true);
    });

    it('compares dates for ordering (>, >=, <, <=)', () => {
      expect(
        eval_('registeredAt > "2024-01-01"', { registeredAt: '2024-06-15' }),
      ).toBe(true);
      expect(
        eval_('registeredAt > "2024-01-01"', { registeredAt: '2023-12-31' }),
      ).toBe(false);
      expect(
        eval_('registeredAt >= "2024-01-15"', { registeredAt: '2024-01-15' }),
      ).toBe(true);
      expect(
        eval_('registeredAt < "2024-06-01"', { registeredAt: '2024-01-15' }),
      ).toBe(true);
      expect(
        eval_('registeredAt <= "2024-01-15"', { registeredAt: '2024-01-15' }),
      ).toBe(true);
    });

    it('IN with date values compares as date type', () => {
      expect(
        eval_('registeredAt IN ["2024-01-15", "2024-06-01"]', {
          registeredAt: '2024-01-15',
        }),
      ).toBe(true);
      expect(
        eval_('registeredAt IN ["2024-01-15", "2024-06-01"]', {
          registeredAt: '2024-03-01',
        }),
      ).toBe(false);
    });
  });
});
