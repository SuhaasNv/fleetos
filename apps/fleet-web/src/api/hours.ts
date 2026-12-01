import { DAYS, DAY_NAMES, type OpeningHours } from './types';

/** First problem in a weekly schedule, or null. Times are "HH:MM", so string order is time order. */
export function validateHours(hours: OpeningHours): string | null {
  for (const day of DAYS) {
    for (const p of hours[day]) {
      if (!p.open || !p.close) {
        return `${DAY_NAMES[day]}: enter both an opening and a closing time.`;
      }
      if (p.open >= p.close) {
        return `${DAY_NAMES[day]}: opening time must be before closing time.`;
      }
    }
  }
  return null;
}

export function summariseHours(hours: OpeningHours): string[] {
  return DAYS.map((d) => {
    const periods = hours[d];
    const text = periods.length
      ? periods.map((p) => `${p.open} to ${p.close}`).join(', ')
      : 'Closed';
    return `${DAY_NAMES[d]}: ${text}`;
  });
}

export const defaultHours = (): OpeningHours => ({
  mon: [{ open: '09:00', close: '18:00' }],
  tue: [{ open: '09:00', close: '18:00' }],
  wed: [{ open: '09:00', close: '18:00' }],
  thu: [{ open: '09:00', close: '18:00' }],
  fri: [{ open: '09:00', close: '18:00' }],
  sat: [],
  sun: [],
});
