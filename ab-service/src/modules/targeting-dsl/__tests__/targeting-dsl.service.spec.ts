import { TargetingDslService } from '../targeting-dsl.service';
import { DslErrorCode } from '../types/validation-error';

describe('TargetingDslService', () => {
  let service: TargetingDslService;

  beforeEach(() => {
    service = new TargetingDslService();
  });

  describe('validate', () => {
    it('valid simple expression', () => {
      const result = service.validate('country == "RU"');
      expect(result.isValid).toBe(true);
      expect(result.normalizedExpression).toBe('country == "RU"');
      expect(result.errors).toHaveLength(0);
    });

    it('valid complex expression', () => {
      const result = service.validate(
        'country IN ["RU", "KZ"] AND appVersion >= "1.6.0" AND platform == "ios"',
      );
      expect(result.isValid).toBe(true);
      expect(result.normalizedExpression).toBe(
        'country IN ["RU", "KZ"] AND appVersion >= "1.6.0" AND platform == "ios"',
      );
    });

    it('normalizes extra whitespace', () => {
      const result = service.validate('country   ==   "RU"');
      expect(result.isValid).toBe(true);
      expect(result.normalizedExpression).toBe('country == "RU"');
    });

    it('rejects empty expression', () => {
      const result = service.validate('');
      expect(result.isValid).toBe(false);
      expect(result.errors[0].code).toBe(DslErrorCode.EMPTY_EXPRESSION);
    });

    it('rejects whitespace-only expression', () => {
      const result = service.validate('   ');
      expect(result.isValid).toBe(false);
      expect(result.errors[0].code).toBe(DslErrorCode.EMPTY_EXPRESSION);
    });

    it('returns parse error for invalid syntax', () => {
      const result = service.validate('country !! "RU"');
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('returns error position for unterminated string', () => {
      const result = service.validate('country == "hello');
      expect(result.isValid).toBe(false);
      expect(result.errors[0].code).toBe(DslErrorCode.UNTERMINATED_STRING);
      expect(result.errors[0].position).toBeDefined();
    });
  });

  describe('evaluate', () => {
    it('returns true for null expression (no targeting)', () => {
      expect(service.evaluate(null, { country: 'RU' })).toBe(true);
      expect(service.evaluate(undefined, {})).toBe(true);
      expect(service.evaluate('', {})).toBe(true);
    });

    it('evaluates simple expression', () => {
      expect(service.evaluate('country == "RU"', { country: 'RU' })).toBe(true);
      expect(service.evaluate('country == "RU"', { country: 'US' })).toBe(
        false,
      );
    });

    it('evaluates IN expression', () => {
      expect(
        service.evaluate('country IN ["RU", "KZ"]', { country: 'KZ' }),
      ).toBe(true);
    });

    it('evaluates complex AND/OR', () => {
      const expr =
        'country IN ["RU", "KZ"] AND (platform == "ios" OR platform == "android")';
      expect(service.evaluate(expr, { country: 'RU', platform: 'ios' })).toBe(
        true,
      );
      expect(service.evaluate(expr, { country: 'US', platform: 'ios' })).toBe(
        false,
      );
    });
  });

  describe('normalize', () => {
    it('normalizes whitespace', () => {
      expect(service.normalize('country   ==   "RU"')).toBe('country == "RU"');
    });

    it('preserves AND/OR structure', () => {
      expect(service.normalize('a == 1 AND b == 2')).toBe('a == 1 AND b == 2');
    });

    it('adds parens around OR inside AND', () => {
      expect(service.normalize('a == 1 AND (b == 2 OR c == 3)')).toBe(
        'a == 1 AND (b == 2 OR c == 3)',
      );
    });
  });

  describe('parse', () => {
    it('returns AST for valid expression', () => {
      const ast = service.parse('country == "RU"');
      expect(ast.type).toBe('comparison');
    });

    it('throws for invalid expression', () => {
      expect(() => service.parse('== "RU"')).toThrow();
    });
  });
});
