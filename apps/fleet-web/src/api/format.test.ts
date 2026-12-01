import { describe, expect, it } from 'vitest';
import { dollarsToMinor, minorToDollars, zonedToUtcIso } from './format';

describe('money', () => {
  it('converts dollars to minor units without float error', () => {
    expect(dollarsToMinor('120')).toBe(12000);
    expect(dollarsToMinor('120.5')).toBe(12050);
    expect(dollarsToMinor('0.29')).toBe(29);
    expect(dollarsToMinor('1.234')).toBeNull();
    expect(dollarsToMinor('abc')).toBeNull();
    expect(minorToDollars(12050)).toBe('120.50');
  });
});

describe('zonedToUtcIso', () => {
  it('reads wall-clock time in the location time zone', () => {
    expect(zonedToUtcIso('2026-12-10T09:00', 'Asia/Singapore')).toBe(
      '2026-12-10T01:00:00.000Z',
    );
    expect(zonedToUtcIso('2026-07-01T09:00', 'America/New_York')).toBe(
      '2026-07-01T13:00:00.000Z',
    );
  });
});
