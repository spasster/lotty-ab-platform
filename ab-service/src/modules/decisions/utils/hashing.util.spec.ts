import {
  hashSubjectForExperiment,
  isInSegment,
  assignVariant,
} from './hashing.util';

describe('hashSubjectForExperiment', () => {
  it('should return consistent hash for same inputs', () => {
    const hash1 = hashSubjectForExperiment('user_123', 'exp_001');
    const hash2 = hashSubjectForExperiment('user_123', 'exp_001');
    expect(hash1).toBe(hash2);
  });

  it('should return different hashes for different users', () => {
    const hash1 = hashSubjectForExperiment('user_123', 'exp_001');
    const hash2 = hashSubjectForExperiment('user_456', 'exp_001');
    expect(hash1).not.toBe(hash2);
  });

  it('should return different hashes for different experiments', () => {
    const hash1 = hashSubjectForExperiment('user_123', 'exp_001');
    const hash2 = hashSubjectForExperiment('user_123', 'exp_002');
    expect(hash1).not.toBe(hash2);
  });

  it('should return same result when same salt is passed explicitly', () => {
    const hash1 = hashSubjectForExperiment('user_123', 'exp_001', 'custom');
    const hash2 = hashSubjectForExperiment('user_123', 'exp_001', 'custom');
    expect(hash1).toBe(hash2);
  });

  it('should return different result for different salt', () => {
    const hash1 = hashSubjectForExperiment('user_123', 'exp_001', 'salt1');
    const hash2 = hashSubjectForExperiment('user_123', 'exp_001', 'salt2');
    expect(hash1).not.toBe(hash2);
  });
});

describe('isInSegment', () => {
  it('should return stable result for same subject and experiment', () => {
    const result1 = isInSegment('user_1', 'exp_1', 50);
    const result2 = isInSegment('user_1', 'exp_1', 50);
    expect(result1).toBe(result2);
  });

  it('should return false when trafficAllocation is 0', () => {
    expect(isInSegment('user_1', 'exp_1', 0)).toBe(false);
    expect(isInSegment('user_999', 'exp_1', 0)).toBe(false);
  });

  it('should return true when trafficAllocation is 100', () => {
    expect(isInSegment('user_1', 'exp_1', 100)).toBe(true);
    expect(isInSegment('user_999', 'exp_1', 100)).toBe(true);
  });

  it('should distribute users roughly when trafficAllocation is 50', () => {
    const experimentId = 'exp_dist';
    const subjectIds = Array.from({ length: 20 }, (_, i) => `user_${i}`);
    const inSegment = subjectIds.filter((id) =>
      isInSegment(id, experimentId, 50),
    );
    const outSegment = subjectIds.filter(
      (id) => !isInSegment(id, experimentId, 50),
    );
    expect(inSegment.length + outSegment.length).toBe(20);
    expect(inSegment.length).toBeGreaterThan(0);
    expect(outSegment.length).toBeGreaterThan(0);
  });
});

describe('assignVariant', () => {
  it('should return same variant for same subject and experiment', () => {
    const variants = [
      { weight: 50, name: 'A' },
      { weight: 30, name: 'B' },
      { weight: 20, name: 'C' },
    ];
    const v1 = assignVariant('user_1', 'exp_1', variants);
    const v2 = assignVariant('user_1', 'exp_1', variants);
    expect(v1).toBe(v2);
    expect(variants).toContain(v1);
  });

  it('should throw when variants array is empty', () => {
    expect(() => assignVariant('user_1', 'exp_1', [])).toThrow(
      'assignVariant: variants array must not be empty',
    );
  });

  it('should always return the only variant when weight is 100', () => {
    const variants = [{ weight: 100, name: 'only' }];
    expect(assignVariant('user_1', 'exp_1', variants)).toEqual(variants[0]);
    expect(assignVariant('user_2', 'exp_1', variants)).toEqual(variants[0]);
  });

  it('should return one of the variants for fixed subject/experiment', () => {
    const variants = [
      { weight: 50, name: 'A' },
      { weight: 30, name: 'B' },
      { weight: 20, name: 'C' },
    ];
    const v = assignVariant('user_foo', 'exp_bar', variants);
    expect(variants).toContain(v);
    const vAgain = assignVariant('user_foo', 'exp_bar', variants);
    expect(v).toBe(vAgain);
  });
});
