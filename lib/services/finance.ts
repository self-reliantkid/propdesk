// Income (rent received) vs expenses and profit, per property and per month.
// Income is counted on a cash basis: payments received in the period.
import type { ScopedDb } from "../db";

export type MonthKey = string; // "2026-03"
export type PropertyFinance = {
  propertyId: string;
  name: string;
  income: number;
  expenses: number;
  profit: number;
  byCategory: Record<string, number>;
  months: Record<MonthKey, { income: number; expenses: number }>;
};

export function monthKey(d: Date): MonthKey {
  return d.toISOString().slice(0, 7);
}

export function monthsBetween(from: Date, to: Date): MonthKey[] {
  const out: MonthKey[] = [];
  let y = from.getUTCFullYear();
  let m = from.getUTCMonth();
  while (y < to.getUTCFullYear() || (y === to.getUTCFullYear() && m <= to.getUTCMonth())) {
    out.push(`${y}-${String(m + 1).padStart(2, "0")}`);
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return out;
}

/** Pure aggregation (unit-tested). */
export function aggregateFinance(
  properties: { id: string; name: string }[],
  payments: { amount: number; paidAt: Date; propertyId: string }[],
  expenses: { amount: number; date: Date; propertyId: string; category: string }[],
  months: MonthKey[],
): { rows: PropertyFinance[]; totals: { income: number; expenses: number; profit: number; months: Record<MonthKey, { income: number; expenses: number }>; byCategory: Record<string, number> } } {
  const rows = new Map<string, PropertyFinance>();
  const blank = () => Object.fromEntries(months.map((m) => [m, { income: 0, expenses: 0 }]));
  for (const p of properties) rows.set(p.id, { propertyId: p.id, name: p.name, income: 0, expenses: 0, profit: 0, byCategory: {}, months: blank() });
  const totals = { income: 0, expenses: 0, profit: 0, months: blank(), byCategory: {} as Record<string, number> };
  for (const p of payments) {
    const r = rows.get(p.propertyId);
    if (!r) continue;
    const k = monthKey(p.paidAt);
    r.income += p.amount;
    totals.income += p.amount;
    if (r.months[k]) r.months[k].income += p.amount;
    if (totals.months[k]) totals.months[k].income += p.amount;
  }
  for (const e of expenses) {
    const r = rows.get(e.propertyId);
    if (!r) continue;
    const k = monthKey(e.date);
    r.expenses += e.amount;
    totals.expenses += e.amount;
    r.byCategory[e.category] = (r.byCategory[e.category] ?? 0) + e.amount;
    totals.byCategory[e.category] = (totals.byCategory[e.category] ?? 0) + e.amount;
    if (r.months[k]) r.months[k].expenses += e.amount;
    if (totals.months[k]) totals.months[k].expenses += e.amount;
  }
  for (const r of rows.values()) r.profit = r.income - r.expenses;
  totals.profit = totals.income - totals.expenses;
  return { rows: [...rows.values()], totals };
}

export async function financeSummary(db: ScopedDb, from: Date, to: Date, opts: { propertyId?: string } = {}) {
  const [properties, payments, expenses] = await Promise.all([
    db.property.findMany({ where: opts.propertyId ? { id: opts.propertyId } : {}, select: { id: true, name: true, archived: true }, orderBy: { name: "asc" } }),
    db.payment.findMany({
      where: { voided: false, paidAt: { gte: from, lte: to }, ...(opts.propertyId ? { lease: { unit: { propertyId: opts.propertyId } } } : {}) },
      select: { amount: true, paidAt: true, lease: { select: { unit: { select: { propertyId: true } } } } },
    }),
    db.expense.findMany({ where: { date: { gte: from, lte: to }, ...(opts.propertyId ? { propertyId: opts.propertyId } : {}) }, select: { amount: true, date: true, propertyId: true, category: true } }),
  ]);
  const months = monthsBetween(from, to);
  const result = aggregateFinance(
    properties,
    payments.map((p) => ({ amount: p.amount, paidAt: p.paidAt, propertyId: p.lease.unit.propertyId })),
    expenses,
    months,
  );
  // hide archived properties that had no activity
  result.rows = result.rows.filter((r) => !properties.find((p) => p.id === r.propertyId)?.archived || r.income || r.expenses);
  return { ...result, months };
}
