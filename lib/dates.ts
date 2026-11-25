// Date helpers. Calendar dates (lease start, due dates…) are stored as UTC midnight of the
// local calendar day so they never shift by a day across timezones. "Today" is always worked
// out in the organisation's timezone.
import { formatInTimeZone } from "date-fns-tz";
import { format as fnsFormat } from "date-fns";

export const DAY_MS = 86_400_000;

/** UTC-midnight Date for a yyyy-mm-dd string. Returns null for empty/invalid input. */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return d;
}

export function toDateInput(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

/** Today's calendar date in the given timezone, as UTC midnight. */
export function todayIn(timezone: string, now: Date = new Date()): Date {
  return parseDateOnly(formatInTimeZone(now, timezone, "yyyy-MM-dd"))!;
}

export function utcDate(y: number, m0: number, d: number): Date {
  return new Date(Date.UTC(y, m0, d));
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function daysInMonth(y: number, m0: number): number {
  return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}

/** Adds calendar months, clamping the day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(d: Date, months: number, preferredDay?: number): Date {
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  const day = Math.min(preferredDay ?? d.getUTCDate(), daysInMonth(y, m));
  return utcDate(y, m, day);
}

export function diffDays(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / DAY_MS);
}

export function startOfMonth(d: Date): Date {
  return utcDate(d.getUTCFullYear(), d.getUTCMonth(), 1);
}
export function endOfMonth(d: Date): Date {
  return utcDate(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
}
export function startOfYear(y: number): Date {
  return utcDate(y, 0, 1);
}
export function endOfYear(y: number): Date {
  return utcDate(y, 11, 31);
}

/** Formats a calendar date (UTC-midnight) with a date-fns pattern. */
export function formatDate(d: Date | string | null | undefined, pattern = "dd/MM/yyyy"): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  // Shift so date-fns (local time) prints the UTC calendar day.
  const shifted = new Date(date.getTime() + date.getTimezoneOffset() * 60_000);
  return fnsFormat(shifted, pattern);
}

/** Formats an instant (timestamp) in the organisation timezone. */
export function formatDateTime(d: Date | null | undefined, timezone: string, pattern = "dd/MM/yyyy HH:mm"): string {
  if (!d) return "";
  return formatInTimeZone(d, timezone, pattern);
}

export function monthLabel(y: number, m0: number): string {
  return fnsFormat(new Date(y, m0, 1), "MMM yyyy");
}
