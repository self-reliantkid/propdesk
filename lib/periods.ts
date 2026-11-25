import { endOfMonth, endOfYear, startOfMonth, startOfYear, utcDate } from "./dates";

export const PERIOD_OPTIONS = [
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "this-year", label: "This year" },
  { value: "last-year", label: "Last year" },
  { value: "last-12", label: "Last 12 months" },
  { value: "all", label: "All time" },
];

export function periodRange(period: string, today: Date): { from: Date; to: Date; label: string } {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  switch (period) {
    case "last-month": {
      const d = utcDate(y, m - 1, 1);
      return { from: d, to: endOfMonth(d), label: "Last month" };
    }
    case "this-year":
      return { from: startOfYear(y), to: endOfYear(y), label: `${y}` };
    case "last-year":
      return { from: startOfYear(y - 1), to: endOfYear(y - 1), label: `${y - 1}` };
    case "last-12":
      return { from: utcDate(y, m - 11, 1), to: endOfMonth(today), label: "Last 12 months" };
    case "all":
      return { from: utcDate(2000, 0, 1), to: utcDate(2100, 0, 1), label: "All time" };
    default:
      return { from: startOfMonth(today), to: endOfMonth(today), label: "This month" };
  }
}
