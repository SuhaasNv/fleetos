export type OperatorStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED';

export interface Operator {
  id: string;
  name: string;
  contactEmail: string;
  contactPhone: string;
  status: OperatorStatus;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
}

export interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}

const DATE = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : DATE.format(date);
}
