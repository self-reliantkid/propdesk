// Report datasets. Each builder returns plain data (summary, tables, optional chart) that the
// PDF, Excel and CSV renderers in lib/reports/render.ts turn into files. Keeping data and layout
// apart means every format shows exactly the same numbers.
import type { ScopedDb } from "../db";
import type { Permission } from "../permissions";
import { diffDays, endOfMonth, endOfYear, startOfMonth, startOfYear, utcDate } from "../dates";
import { summarizeBalance } from "../domain/rent";
import { aggregateFinance, monthsBetween } from "../services/finance";
import { EXPENSE_CATEGORIES, JOB_STATUS, PAYMENT_METHODS, URGENCY, labelOf } from "../constants";

export type ColKind = "text" | "money" | "date" | "int" | "pct";
export type Col = { key: string; label: string; kind?: ColKind; width?: number };
export type Cell = string | number | Date | null | undefined;
export type Row = Record<string, Cell>;
export type Section = { title: string; columns: Col[]; rows: Row[]; totals?: Row; note?: string };
export type SummaryItem = { label: string; value: number | string; kind?: ColKind };
export type Chart = { title: string; labels: string[]; series: { name: string; color: string; values: number[] }[] };
export type Report = { kind: ReportKind; title: string; summary: SummaryItem[]; sections: Section[]; charts: Chart[] };

export const REPORT_KINDS = {
  rent: { label: "Rent collection", perm: "reports.operational", description: "Rent due and received per tenant, payments list, arrears." },
  occupancy: { label: "Occupancy", perm: "reports.operational", description: "Occupied and vacant units per property, leases starting and ending." },
  maintenance: { label: "Maintenance", perm: "reports.operational", description: "Repairs logged and completed, costs by property and category." },
  expenses: { label: "Expenses", perm: "expense.view", description: "Money spent by category and property, with every expense listed." },
  profit: { label: "Profit & loss", perm: "reports.financial", description: "Income vs expenses and profit per property and month (owners only)." },
} as const satisfies Record<string, { label: string; perm: Permission; description: string }>;

export type ReportKind = keyof typeof REPORT_KINDS;
export const BLUE = "#2a6fdb";
export const ORANGE = "#e8833a";

export type Range = { from: Date; to: Date; label: string; kind: "month" | "year"; asOf: Date };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** range=month&month=2026-03 or range=year&year=2026. Defaults to the current month. */
export function parseRange(params: URLSearchParams, today: Date): Range {
  const kind = params.get("range") === "year" ? "year" : "month";
  if (kind === "year") {
    const y = Number(params.get("year")) || today.getUTCFullYear();
    const from = startOfYear(y);
    const to = endOfYear(y);
    return { from, to, label: `Year ${y}`, kind, asOf: to < today ? to : today };
  }
  const m = /^(\d{4})-(\d{2})$/.exec(params.get("month") ?? "");
  const d = m ? utcDate(Number(m[1]), Number(m[2]) - 1, 1) : startOfMonth(today);
  const to = endOfMonth(d);
  return { from: d, to, label: `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`, kind, asOf: to < today ? to : today };
}

const monthLabel = (k: string) => MONTHS[Number(k.slice(5)) - 1];
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const inRange = (d: Date | null | undefined, r: Range) => !!d && d >= r.from && d <= r.to;

type Opts = { propertyId?: string; propertyIds?: string[] | null; showCosts?: boolean };
function propFilter(o: Opts) {
  if (o.propertyId) return { propertyId: o.propertyId };
  if (o.propertyIds) return { propertyId: { in: o.propertyIds } };
  return {};
}
function unitPropFilter(o: Opts) {
  const f = propFilter(o);
  return "propertyId" in f ? { unit: f } : {};
}

// ---------------------------------------------------------------- rent
export async function rentReport(db: ScopedDb, r: Range, o: Opts): Promise<Report> {
  const leases = await db.lease.findMany({
    where: { ...unitPropFilter(o), OR: [{ charges: { some: { dueDate: { lte: r.to } } } }, { payments: { some: { paidAt: { gte: r.from, lte: r.to } } } }] },
    include: {
      tenant: { select: { fullName: true, phone: true } },
      unit: { select: { unitNumber: true, property: { select: { name: true } } } },
      charges: { select: { dueDate: true, amount: true } },
      payments: { select: { paidAt: true, amount: true, voided: true, receiptNo: true, method: true, reference: true } },
    },
  });
  const rows: Row[] = [];
  const allPayments: Row[] = [];
  for (const l of leases) {
    const charged = sum(l.charges.filter((c) => inRange(c.dueDate, r)), (c) => c.amount);
    const valid = l.payments.filter((p) => !p.voided);
    const paid = sum(valid.filter((p) => inRange(p.paidAt, r)), (p) => p.amount);
    const s = summarizeBalance(
      l.charges.filter((c) => c.dueDate <= r.asOf),
      valid.filter((p) => p.paidAt <= r.asOf),
      r.asOf,
    );
    if (!charged && !paid && s.balance === 0) continue;
    rows.push({ tenant: l.tenant.fullName, property: l.unit.property.name, unit: l.unit.unitNumber, lease: l.startDate, charged, paid, balance: s.balance, overdue: s.overdueAmount, days: s.daysOverdue || null });
    for (const p of valid.filter((p) => inRange(p.paidAt, r)))
      allPayments.push({ date: p.paidAt, receipt: p.receiptNo, tenant: l.tenant.fullName, where: `${l.unit.property.name} ${l.unit.unitNumber}`, method: labelOf(PAYMENT_METHODS, p.method), reference: p.reference, amount: p.amount });
  }
  rows.sort((a, b) => (b.overdue as number) - (a.overdue as number) || String(a.tenant).localeCompare(String(b.tenant)));
  allPayments.sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime());
  const expected = sum(rows, (x) => x.charged as number);
  const collected = sum(rows, (x) => x.paid as number);
  const arrears = sum(rows, (x) => Math.max(0, x.overdue as number));
  const late = rows.filter((x) => (x.overdue as number) > 0).length;

  const charts: Chart[] = [];
  if (r.kind === "year") {
    const months = monthsBetween(r.from, r.to);
    const exp = Object.fromEntries(months.map((m) => [m, 0]));
    const col = Object.fromEntries(months.map((m) => [m, 0]));
    for (const l of leases) {
      for (const c of l.charges) if (inRange(c.dueDate, r)) exp[c.dueDate.toISOString().slice(0, 7)] += c.amount;
      for (const p of l.payments) if (!p.voided && inRange(p.paidAt, r)) col[p.paidAt.toISOString().slice(0, 7)] += p.amount;
    }
    charts.push({
      title: "Rent due vs received, by month",
      labels: months.map(monthLabel),
      series: [
        { name: "Rent due", color: BLUE, values: months.map((m) => exp[m]) },
        { name: "Received", color: ORANGE, values: months.map((m) => col[m]) },
      ],
    });
  }
  return {
    kind: "rent",
    title: "Rent collection report",
    summary: [
      { label: "Rent due in period", value: expected, kind: "money" },
      { label: "Rent received in period", value: collected, kind: "money" },
      { label: "Collection rate", value: expected ? Math.round((collected / expected) * 100) : 0, kind: "pct" },
      { label: "Overdue at end of period", value: arrears, kind: "money" },
      { label: "Tenants behind on rent", value: late, kind: "int" },
      { label: "Payments recorded", value: allPayments.length, kind: "int" },
    ],
    charts,
    sections: [
      {
        title: "Rent by tenant",
        note: "Balance and overdue are as at the end of the period (or today). A negative balance means rent paid in advance.",
        columns: [
          { key: "tenant", label: "Tenant", width: 0.17 },
          { key: "property", label: "Property", width: 0.14 },
          { key: "unit", label: "Unit", width: 0.06 },
          { key: "lease", label: "Lease from", kind: "date", width: 0.1 },
          { key: "charged", label: "Due in period", kind: "money", width: 0.115 },
          { key: "paid", label: "Paid in period", kind: "money", width: 0.115 },
          { key: "balance", label: "Balance", kind: "money", width: 0.105 },
          { key: "overdue", label: "Overdue", kind: "money", width: 0.105 },
          { key: "days", label: "Days late", kind: "int", width: 0.08 },
        ],
        rows,
        totals: { tenant: "Total", charged: expected, paid: collected, balance: sum(rows, (x) => x.balance as number), overdue: arrears },
      },
      {
        title: "Payments received",
        columns: [
          { key: "date", label: "Date", kind: "date", width: 0.11 },
          { key: "receipt", label: "Receipt", width: 0.12 },
          { key: "tenant", label: "Tenant", width: 0.2 },
          { key: "where", label: "Property / unit", width: 0.2 },
          { key: "method", label: "Method", width: 0.12 },
          { key: "reference", label: "Reference", width: 0.12 },
          { key: "amount", label: "Amount", kind: "money", width: 0.13 },
        ],
        rows: allPayments,
        totals: { date: "Total", amount: collected },
      },
    ],
  };
}

// ---------------------------------------------------------------- occupancy
export async function occupancyReport(db: ScopedDb, r: Range, o: Opts): Promise<Report> {
  const props = await db.property.findMany({
    where: { archived: false, ...(o.propertyId ? { id: o.propertyId } : o.propertyIds ? { id: { in: o.propertyIds } } : {}) },
    orderBy: { name: "asc" },
    include: { units: { include: { leases: { include: { tenant: { select: { fullName: true } } } } } } },
  });
  const at = r.asOf;
  const occupiedOn = (leases: { startDate: Date; endDate: Date | null; status: string }[], d: Date) =>
    leases.some((l) => l.status !== "UPCOMING" && l.startDate <= d && (!l.endDate || l.endDate >= d));
  const perProp: Row[] = [];
  const vacant: Row[] = [];
  const moves: Row[] = [];
  let totalUnits = 0;
  let totalOcc = 0;
  for (const p of props) {
    let occ = 0;
    let repair = 0;
    for (const u of p.units) {
      const isOcc = occupiedOn(u.leases, at);
      if (isOcc) occ++;
      else if (u.status === "MAINTENANCE") repair++;
      if (!isOcc) {
        const last = u.leases.filter((l) => l.endDate && l.endDate < at).sort((a, b) => b.endDate!.getTime() - a.endDate!.getTime())[0];
        vacant.push({ property: p.name, unit: u.unitNumber, status: u.status === "MAINTENANCE" ? "Under repair" : "Vacant", since: last?.endDate ?? null, days: last?.endDate ? diffDays(at, last.endDate) : null, rent: u.rentAmount });
      }
      for (const l of u.leases) {
        if (inRange(l.startDate, r)) moves.push({ date: l.startDate, event: "Moved in / lease started", tenant: l.tenant.fullName, where: `${p.name} ${u.unitNumber}`, rent: l.rentAmount });
        if (inRange(l.endDate, r) && l.status !== "RENEWED") moves.push({ date: l.endDate, event: l.status === "TERMINATED" ? "Lease terminated" : "Lease ended", tenant: l.tenant.fullName, where: `${p.name} ${u.unitNumber}`, rent: l.rentAmount });
        if (inRange(l.endDate, r) && l.status === "RENEWED") moves.push({ date: l.endDate, event: "Renewed", tenant: l.tenant.fullName, where: `${p.name} ${u.unitNumber}`, rent: l.rentAmount });
      }
    }
    totalUnits += p.units.length;
    totalOcc += occ;
    perProp.push({ property: p.name, units: p.units.length, occupied: occ, vacant: p.units.length - occ - repair, repair, rate: p.units.length ? Math.round((occ / p.units.length) * 100) : 0 });
  }
  moves.sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime());
  const charts: Chart[] = [];
  if (r.kind === "year") {
    const months = monthsBetween(r.from, r.to).filter((m) => utcDate(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1) <= r.asOf);
    const units = props.flatMap((p) => p.units);
    charts.push({
      title: "Occupied units at the end of each month",
      labels: months.map(monthLabel),
      series: [
        {
          name: "Occupied units",
          color: BLUE,
          values: months.map((m) => {
            const end = endOfMonth(utcDate(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1));
            const d = end > r.asOf ? r.asOf : end;
            return units.filter((u) => occupiedOn(u.leases, d)).length;
          }),
        },
      ],
    });
  }
  return {
    kind: "occupancy",
    title: "Occupancy report",
    summary: [
      { label: "Units", value: totalUnits, kind: "int" },
      { label: "Occupied", value: totalOcc, kind: "int" },
      { label: "Not occupied", value: totalUnits - totalOcc, kind: "int" },
      { label: "Occupancy rate", value: totalUnits ? Math.round((totalOcc / totalUnits) * 100) : 0, kind: "pct" },
      { label: "Leases started", value: moves.filter((m) => String(m.event).startsWith("Moved")).length, kind: "int" },
      { label: "Leases ended", value: moves.filter((m) => String(m.event).startsWith("Lease")).length, kind: "int" },
    ],
    charts,
    sections: [
      {
        title: "Occupancy by property",
        note: "Counted on the last day of the period (or today).",
        columns: [
          { key: "property", label: "Property", width: 0.35 },
          { key: "units", label: "Units", kind: "int", width: 0.13 },
          { key: "occupied", label: "Occupied", kind: "int", width: 0.13 },
          { key: "vacant", label: "Vacant", kind: "int", width: 0.13 },
          { key: "repair", label: "Under repair", kind: "int", width: 0.13 },
          { key: "rate", label: "Occupancy", kind: "pct", width: 0.13 },
        ],
        rows: perProp,
        totals: { property: "Total", units: totalUnits, occupied: totalOcc, vacant: sum(perProp, (x) => x.vacant as number), repair: sum(perProp, (x) => x.repair as number), rate: totalUnits ? Math.round((totalOcc / totalUnits) * 100) : 0 },
      },
      {
        title: "Empty units",
        columns: [
          { key: "property", label: "Property", width: 0.28 },
          { key: "unit", label: "Unit", width: 0.12 },
          { key: "status", label: "Status", width: 0.15 },
          { key: "since", label: "Empty since", kind: "date", width: 0.15 },
          { key: "days", label: "Days empty", kind: "int", width: 0.13 },
          { key: "rent", label: "Asking rent", kind: "money", width: 0.17 },
        ],
        rows: vacant,
      },
      {
        title: "Move-ins, move-outs and renewals",
        columns: [
          { key: "date", label: "Date", kind: "date", width: 0.13 },
          { key: "event", label: "Event", width: 0.22 },
          { key: "tenant", label: "Tenant", width: 0.25 },
          { key: "where", label: "Property / unit", width: 0.25 },
          { key: "rent", label: "Rent", kind: "money", width: 0.15 },
        ],
        rows: moves,
      },
    ],
  };
}

// ---------------------------------------------------------------- maintenance
export async function maintenanceReport(db: ScopedDb, r: Range, o: Opts): Promise<Report> {
  const jobs = await db.maintenanceJob.findMany({
    where: { ...propFilter(o), OR: [{ reportedAt: { gte: r.from, lte: r.to } }, { completedAt: { gte: r.from, lte: r.to } }] },
    include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } }, category: { select: { name: true } }, contractor: { select: { name: true } } },
    orderBy: { reportedAt: "asc" },
  });
  const openNow = await db.maintenanceJob.count({ where: { ...propFilter(o), status: { in: ["REPORTED", "ASSESSED", "QUOTED", "APPROVED", "IN_PROGRESS"] } } });
  const completed = jobs.filter((j) => inRange(j.completedAt, r));
  const cost = (j: (typeof jobs)[number]) => j.actualCost ?? 0;
  const spent = sum(completed, cost);
  const durations = completed.filter((j) => j.completedAt).map((j) => diffDays(j.completedAt!, j.reportedAt));
  const byProp = new Map<string, { count: number; done: number; cost: number }>();
  const byCat = new Map<string, { count: number; cost: number }>();
  for (const j of jobs) {
    const p = byProp.get(j.property.name) ?? { count: 0, done: 0, cost: 0 };
    p.count++;
    if (inRange(j.completedAt, r)) {
      p.done++;
      p.cost += cost(j);
    }
    byProp.set(j.property.name, p);
    const cname = j.category?.name ?? "Uncategorised";
    const c = byCat.get(cname) ?? { count: 0, cost: 0 };
    c.count++;
    if (inRange(j.completedAt, r)) c.cost += cost(j);
    byCat.set(cname, c);
  }
  const showCosts = o.showCosts !== false;
  const listCols: Col[] = [
    { key: "ref", label: "Ref", width: 0.08 },
    { key: "reported", label: "Reported", kind: "date", width: 0.1 },
    { key: "title", label: "Repair", width: 0.22 },
    { key: "where", label: "Property / unit", width: 0.17 },
    { key: "category", label: "Category", width: 0.11 },
    { key: "urgency", label: "Urgency", width: 0.08 },
    { key: "status", label: "Status", width: 0.1 },
    ...(showCosts ? [{ key: "cost", label: "Cost", kind: "money" as const, width: 0.14 }] : [{ key: "contractor", label: "Contractor", width: 0.14 }]),
  ];
  return {
    kind: "maintenance",
    title: "Maintenance report",
    summary: [
      { label: "Repairs logged", value: jobs.filter((j) => inRange(j.reportedAt, r)).length, kind: "int" },
      { label: "Repairs completed", value: completed.length, kind: "int" },
      { label: "Open repairs now", value: openNow, kind: "int" },
      ...(showCosts ? [{ label: "Spent on completed repairs", value: spent, kind: "money" as const }] : []),
      { label: "Average days to complete", value: durations.length ? Math.round(sum(durations, (x) => x) / durations.length) : "-", kind: "int" },
      { label: "Emergencies", value: jobs.filter((j) => j.urgency === "EMERGENCY").length, kind: "int" },
    ],
    charts: [],
    sections: [
      {
        title: "Repairs by property",
        columns: [
          { key: "property", label: "Property", width: 0.4 },
          { key: "count", label: "Repairs", kind: "int", width: 0.2 },
          { key: "done", label: "Completed", kind: "int", width: 0.2 },
          ...(showCosts ? [{ key: "cost", label: "Cost", kind: "money" as const, width: 0.2 }] : []),
        ],
        rows: [...byProp.entries()].map(([property, v]) => ({ property, ...v })),
        totals: { property: "Total", count: jobs.length, done: completed.length, cost: spent },
      },
      {
        title: "Repairs by category",
        columns: [
          { key: "category", label: "Category", width: 0.5 },
          { key: "count", label: "Repairs", kind: "int", width: 0.25 },
          ...(showCosts ? [{ key: "cost", label: "Cost", kind: "money" as const, width: 0.25 }] : []),
        ],
        rows: [...byCat.entries()].sort((a, b) => b[1].count - a[1].count).map(([category, v]) => ({ category, ...v })),
      },
      {
        title: "All repairs in the period",
        note: showCosts ? "Cost is the final cost of completed repairs." : undefined,
        columns: listCols,
        rows: jobs.map((j) => ({
          ref: j.reference,
          reported: j.reportedAt,
          title: j.title,
          where: `${j.property.name}${j.unit ? ` ${j.unit.unitNumber}` : ""}`,
          category: j.category?.name ?? "-",
          urgency: labelOf(URGENCY, j.urgency),
          status: labelOf(JOB_STATUS, j.status),
          cost: j.actualCost ?? null,
          contractor: j.contractor?.name ?? "-",
        })),
      },
    ],
  };
}

// ---------------------------------------------------------------- expenses
export async function expensesReport(db: ScopedDb, r: Range, o: Opts): Promise<Report> {
  const expenses = await db.expense.findMany({
    where: { ...propFilter(o), date: { gte: r.from, lte: r.to } },
    include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } },
    orderBy: { date: "asc" },
  });
  const total = sum(expenses, (e) => e.amount);
  const group = (f: (e: (typeof expenses)[number]) => string) => {
    const m = new Map<string, { count: number; amount: number }>();
    for (const e of expenses) {
      const k = f(e);
      const v = m.get(k) ?? { count: 0, amount: 0 };
      v.count++;
      v.amount += e.amount;
      m.set(k, v);
    }
    return [...m.entries()].sort((a, b) => b[1].amount - a[1].amount);
  };
  const cats = group((e) => labelOf(EXPENSE_CATEGORIES, e.category));
  return {
    kind: "expenses",
    title: "Expenses report",
    summary: [
      { label: "Total spent", value: total, kind: "money" },
      { label: "Number of expenses", value: expenses.length, kind: "int" },
      { label: "Largest category", value: cats[0] ? cats[0][0] : "-" },
    ],
    charts: [],
    sections: [
      {
        title: "By category",
        columns: [
          { key: "name", label: "Category", width: 0.45 },
          { key: "count", label: "Items", kind: "int", width: 0.15 },
          { key: "amount", label: "Amount", kind: "money", width: 0.2 },
          { key: "share", label: "Share", kind: "pct", width: 0.2 },
        ],
        rows: cats.map(([name, v]) => ({ name, ...v, share: total ? Math.round((v.amount / total) * 100) : 0 })),
        totals: { name: "Total", count: expenses.length, amount: total },
      },
      {
        title: "By property",
        columns: [
          { key: "name", label: "Property", width: 0.55 },
          { key: "count", label: "Items", kind: "int", width: 0.2 },
          { key: "amount", label: "Amount", kind: "money", width: 0.25 },
        ],
        rows: group((e) => e.property.name).map(([name, v]) => ({ name, ...v })),
      },
      {
        title: "All expenses",
        columns: [
          { key: "date", label: "Date", kind: "date", width: 0.11 },
          { key: "category", label: "Category", width: 0.15 },
          { key: "description", label: "Description", width: 0.3 },
          { key: "where", label: "Property / unit", width: 0.18 },
          { key: "vendor", label: "Paid to", width: 0.12 },
          { key: "amount", label: "Amount", kind: "money", width: 0.14 },
        ],
        rows: expenses.map((e) => ({
          date: e.date,
          category: labelOf(EXPENSE_CATEGORIES, e.category),
          description: e.description,
          where: `${e.property.name}${e.unit ? ` ${e.unit.unitNumber}` : ""}`,
          vendor: e.vendor ?? "",
          amount: e.amount,
        })),
        totals: { date: "Total", amount: total },
      },
    ],
  };
}

// ---------------------------------------------------------------- profit
export async function profitReport(db: ScopedDb, r: Range, o: Opts): Promise<Report> {
  const [properties, payments, expenses] = await Promise.all([
    db.property.findMany({ where: o.propertyId ? { id: o.propertyId } : {}, select: { id: true, name: true, archived: true }, orderBy: { name: "asc" } }),
    db.payment.findMany({ where: { voided: false, paidAt: { gte: r.from, lte: r.to }, ...("unit" in unitPropFilter(o) ? { lease: unitPropFilter(o) } : {}) }, select: { amount: true, paidAt: true, lease: { select: { unit: { select: { propertyId: true } } } } } }),
    db.expense.findMany({ where: { date: { gte: r.from, lte: r.to }, ...propFilter(o) }, select: { amount: true, date: true, propertyId: true, category: true } }),
  ]);
  const months = monthsBetween(r.from, r.to);
  const f = aggregateFinance(
    properties,
    payments.map((p) => ({ amount: p.amount, paidAt: p.paidAt, propertyId: p.lease.unit.propertyId })),
    expenses,
    months,
  );
  const rows = f.rows.filter((x) => !properties.find((p) => p.id === x.propertyId)?.archived || x.income || x.expenses);
  const t = f.totals;
  return {
    kind: "profit",
    title: "Profit & loss report",
    summary: [
      { label: "Income (rent received)", value: t.income, kind: "money" },
      { label: "Expenses", value: t.expenses, kind: "money" },
      { label: "Profit", value: t.profit, kind: "money" },
      { label: "Profit margin", value: t.income ? Math.round((t.profit / t.income) * 100) : 0, kind: "pct" },
    ],
    charts:
      r.kind === "year"
        ? [
            {
              title: "Income vs expenses, by month",
              labels: months.map(monthLabel),
              series: [
                { name: "Income", color: BLUE, values: months.map((m) => t.months[m].income) },
                { name: "Expenses", color: ORANGE, values: months.map((m) => t.months[m].expenses) },
              ],
            },
          ]
        : [],
    sections: [
      {
        title: "Profit per property",
        note: "Income is rent actually received in the period (cash basis).",
        columns: [
          { key: "name", label: "Property", width: 0.4 },
          { key: "income", label: "Income", kind: "money", width: 0.2 },
          { key: "expenses", label: "Expenses", kind: "money", width: 0.2 },
          { key: "profit", label: "Profit", kind: "money", width: 0.2 },
        ],
        rows: rows.map((x) => ({ name: x.name, income: x.income, expenses: x.expenses, profit: x.profit })),
        totals: { name: "Total", income: t.income, expenses: t.expenses, profit: t.profit },
      },
      ...(r.kind === "year"
        ? [
            {
              title: "Month by month",
              columns: [
                { key: "month", label: "Month", width: 0.25 },
                { key: "income", label: "Income", kind: "money" as const, width: 0.25 },
                { key: "expenses", label: "Expenses", kind: "money" as const, width: 0.25 },
                { key: "profit", label: "Profit", kind: "money" as const, width: 0.25 },
              ],
              rows: months.map((m) => ({ month: `${MONTHS_LONG[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`, income: t.months[m].income, expenses: t.months[m].expenses, profit: t.months[m].income - t.months[m].expenses })),
              totals: { month: "Total", income: t.income, expenses: t.expenses, profit: t.profit },
            },
          ]
        : []),
      {
        title: "Expenses by category",
        columns: [
          { key: "name", label: "Category", width: 0.6 },
          { key: "amount", label: "Amount", kind: "money", width: 0.4 },
        ],
        rows: Object.entries(t.byCategory)
          .sort((a, b) => b[1] - a[1])
          .map(([c, amount]) => ({ name: labelOf(EXPENSE_CATEGORIES, c), amount })),
      },
    ],
  };
}

export const BUILDERS: Record<ReportKind, (db: ScopedDb, r: Range, o: Opts) => Promise<Report>> = {
  rent: rentReport,
  occupancy: occupancyReport,
  maintenance: maintenanceReport,
  expenses: expensesReport,
  profit: profitReport,
};

export function allowedKinds(can: (p: Permission) => boolean): ReportKind[] {
  return (Object.keys(REPORT_KINDS) as ReportKind[]).filter((k) => can(REPORT_KINDS[k].perm) && can("reports.operational"));
}
