import { describe, expect, it } from 'vitest';
import { normalizeCns } from './cns';

describe('normalizeCns', () => {
  it('keeps a valid 15-digit CNS', () => {
    expect(normalizeCns('123456789012345')).toBe('123456789012345');
    expect(normalizeCns('898 0011 2345 6789')).toBe('898001123456789');
  });

  it('strips spaces, dots and hyphens', () => {
    expect(normalizeCns('123.456.789.012-345')).toBe('123456789012345');
    expect(normalizeCns('  123 456 789 012 345  ')).toBe('123456789012345');
  });

  it('returns an empty string for blank input', () => {
    expect(normalizeCns('')).toBe('');
    expect(normalizeCns('   ')).toBe('');
    expect(normalizeCns(' . - ')).toBe('');
  });

  it('rejects 14 and 16 digits', () => {
    expect(normalizeCns('12345678901234')).toBeNull();
    expect(normalizeCns('1234567890123456')).toBeNull();
  });

  it('rejects all-zero CNS', () => {
    expect(normalizeCns('000000000000000')).toBeNull();
    expect(normalizeCns('000.000.000-000000')).toBeNull();
  });

  it('rejects non-digit characters that survive trimming', () => {
    expect(normalizeCns('12345678901234A')).toBeNull();
    expect(normalizeCns('1234567890 1234X')).toBeNull();
  });

  it('returns null for non-string input', () => {
    expect(normalizeCns(null)).toBeNull();
    expect(normalizeCns(undefined)).toBeNull();
    expect(normalizeCns(123456789012345)).toBeNull();
    expect(normalizeCns({})).toBeNull();
    expect(normalizeCns([])).toBeNull();
  });

  it('does not validate check digits (documented limitation: CADSUS confirms the registration)', () => {
    expect(normalizeCns('111111111111111')).toBe('111111111111111');
  });
});
