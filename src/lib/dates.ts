// All plan dates are local calendar dates as "YYYY-MM-DD" strings.

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function weekday(s: string): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  return parseISODate(s).getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

/** First day of the week containing `date`, given the week start weekday. */
export function weekStartFor(date: string, weekStartsOn: number): string {
  const diff = (weekday(date) - weekStartsOn + 7) % 7;
  return addDays(date, -diff);
}

export function today(): string {
  return toISODate(new Date());
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86400000);
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dayShort = (s: string) => DAY_SHORT[weekday(s)];
export const dayLong = (i: number) => DAY_LONG[i];
export function monthDay(s: string): string {
  const d = parseISODate(s);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
