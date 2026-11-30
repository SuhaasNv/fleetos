import type { Money } from './types';

export function formatMoney(m: Money): string {
  return new Intl.NumberFormat('en-SG', {
    style: 'currency',
    currency: m.currency,
  }).format(m.amountMinor / 100);
}

/** "120" or "120.50" to minor units; null if it is not a plain dollar amount. Integer maths, no floats. */
export function dollarsToMinor(input: string): number | null {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

export const minorToDollars = (minor: number): string =>
  (minor / 100).toFixed(2);

function offsetMinutes(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(utcMs));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    n('year'),
    n('month') - 1,
    n('day'),
    n('hour'),
    n('minute'),
    n('second'),
  );
  return (asUtc - Math.floor(utcMs / 1000) * 1000) / 60000;
}

/** "2026-12-10T09:00" typed as wall-clock time in `timeZone`, as a UTC ISO string. */
export function zonedToUtcIso(local: string, timeZone: string): string {
  const [date = '', time = ''] = local.split('T');
  const [y = 0, mo = 1, d = 1] = date.split('-').map(Number);
  const [h = 0, mi = 0] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetMinutes(guess, timeZone) * 60000;
  // A second pass settles times near a daylight-saving change.
  const ms = guess - offsetMinutes(first, timeZone) * 60000;
  return new Date(ms).toISOString();
}

export function formatInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-SG', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}
