// Rent schedule and balance calculations. Pure functions (no database) so they can be unit-tested.
//
// Conventions
//  • lease.rentAmount is the MONTHLY rent (or the WEEKLY rent for weekly leases), in minor units.
//  • Rent is charged per period in advance: a period's charge is due on the period's first day.
//    Quarterly = 3 × monthly rent, yearly = 12 × monthly rent, etc.
//  • If the lease ends part-way through a period, the last charge is pro-rated by days.
//  • Payments are applied to the oldest charge first (FIFO). Extra money is kept as credit
//    (an advance payment) and used for the next charges automatically.
import { addDays, addMonths, diffDays } from "../dates";
import type { RentFrequency } from "../constants";

export const FREQUENCY_MONTHS: Record<Exclude<RentFrequency, "WEEKLY">, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMI_ANNUAL: 6,
  ANNUAL: 12,
};

export type LeaseTerms = {
  startDate: Date;
  endDate: Date | null;
  rentAmount: number;
  frequency: string;
};

export type Period = { periodStart: Date; periodEnd: Date; dueDate: Date; amount: number; description: string };

/** Amount charged for one full period. */
export function periodAmount(rentAmount: number, frequency: string): number {
  if (frequency === "WEEKLY") return rentAmount;
  return rentAmount * (FREQUENCY_MONTHS[frequency as keyof typeof FREQUENCY_MONTHS] ?? 1);
}

function periodBounds(start: Date, frequency: string, index: number): { from: Date; to: Date } {
  if (frequency === "WEEKLY") {
    const from = addDays(start, index * 7);
    return { from, to: addDays(from, 6) };
  }
  const m = FREQUENCY_MONTHS[frequency as keyof typeof FREQUENCY_MONTHS] ?? 1;
  const day = start.getUTCDate();
  const from = addMonths(start, index * m, day);
  const next = addMonths(start, (index + 1) * m, day);
  return { from, to: addDays(next, -1) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function short(d: Date) {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * All rent periods of a lease whose due date is on or before `through`.
 * Stops at the lease end date. Max 1000 periods as a safety net.
 */
export function rentPeriods(lease: LeaseTerms, through: Date): Period[] {
  const out: Period[] = [];
  const full = periodAmount(lease.rentAmount, lease.frequency);
  for (let i = 0; i < 1000; i++) {
    const { from, to } = periodBounds(lease.startDate, lease.frequency, i);
    if (from > through) break;
    if (lease.endDate && from > lease.endDate) break;
    let end = to;
    let amount = full;
    if (lease.endDate && lease.endDate < to) {
      end = lease.endDate;
      const fullDays = diffDays(to, from) + 1;
      const days = diffDays(end, from) + 1;
      amount = Math.round((full * days) / fullDays);
    }
    out.push({ periodStart: from, periodEnd: end, dueDate: from, amount, description: `Rent ${short(from)} – ${short(end)}` });
  }
  return out;
}

export type ChargeLike = { id?: string; dueDate: Date; amount: number; description?: string; type?: string };
export type PaymentLike = { id?: string; paidAt: Date; amount: number; voided?: boolean; receiptNo?: string; method?: string; reference?: string | null };

export type BalanceSummary = {
  /** Sum of charges due on or before today */
  dueCharged: number;
  /** Sum of all charges including ones not yet due */
  totalCharged: number;
  totalPaid: number;
  /** dueCharged − paid. Positive = owes money, negative = in credit (advance) */
  balance: number;
  /** Amount of charges whose due date has passed and are not covered by payments */
  overdueAmount: number;
  /** Due date of the oldest charge not fully paid (past due), or null */
  oldestUnpaidDue: Date | null;
  daysOverdue: number;
  /** Next charge not yet fully covered (may be in the future) */
  nextDue: { dueDate: Date; amount: number } | null;
  credit: number;
};

/** FIFO allocation of payments to charges. `today` is the org-local calendar date. */
export function summarizeBalance(charges: ChargeLike[], payments: PaymentLike[], today: Date): BalanceSummary {
  const sorted = [...charges].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const valid = payments.filter((p) => !p.voided);
  const totalPaid = valid.reduce((s, p) => s + p.amount, 0);
  const totalCharged = sorted.reduce((s, c) => s + c.amount, 0);
  const dueCharged = sorted.filter((c) => c.dueDate <= today).reduce((s, c) => s + c.amount, 0);

  let pool = totalPaid;
  let overdueAmount = 0;
  let oldestUnpaidDue: Date | null = null;
  let nextDue: BalanceSummary["nextDue"] = null;
  for (const c of sorted) {
    const covered = Math.min(pool, c.amount);
    pool -= covered;
    const unpaid = c.amount - covered;
    if (unpaid > 0) {
      if (c.dueDate < today) {
        overdueAmount += unpaid;
        if (!oldestUnpaidDue) oldestUnpaidDue = c.dueDate;
      } else if (!nextDue) {
        nextDue = { dueDate: c.dueDate, amount: unpaid };
      }
    }
  }
  const balance = dueCharged - totalPaid;
  return {
    dueCharged,
    totalCharged,
    totalPaid,
    balance,
    overdueAmount,
    oldestUnpaidDue,
    daysOverdue: oldestUnpaidDue ? diffDays(today, oldestUnpaidDue) : 0,
    nextDue,
    credit: balance < 0 ? -balance : 0,
  };
}

export type LedgerEntry = {
  date: Date;
  kind: "CHARGE" | "PAYMENT";
  description: string;
  debit: number;
  credit: number;
  balance: number;
  ref?: string;
  id?: string;
  voided?: boolean;
};

/** Statement-style ledger with running balance (charges increase, payments decrease). */
export function buildLedger(charges: ChargeLike[], payments: PaymentLike[], includeFutureFrom?: Date): LedgerEntry[] {
  const rows: Omit<LedgerEntry, "balance">[] = [
    ...charges
      .filter((c) => !includeFutureFrom || c.dueDate <= includeFutureFrom)
      .map((c) => ({ date: c.dueDate, kind: "CHARGE" as const, description: c.description ?? "Charge", debit: c.amount, credit: 0, id: c.id })),
    ...payments.map((p) => ({
      date: p.paidAt,
      kind: "PAYMENT" as const,
      description: `Payment${p.method ? ` (${p.method.replace("_", " ").toLowerCase()})` : ""}${p.reference ? ` ref ${p.reference}` : ""}${p.voided ? " — VOIDED" : ""}`,
      debit: 0,
      credit: p.voided ? 0 : p.amount,
      ref: p.receiptNo,
      id: p.id,
      voided: p.voided,
    })),
  ];
  // charges before payments on the same day
  rows.sort((a, b) => a.date.getTime() - b.date.getTime() || (a.kind === b.kind ? 0 : a.kind === "CHARGE" ? -1 : 1));
  let bal = 0;
  return rows.map((r) => {
    bal += r.debit - r.credit;
    return { ...r, balance: bal };
  });
}

/** Classifies a new payment as full, partial or advance relative to what is currently due. */
export function classifyPayment(amount: number, balanceBefore: number): "FULL" | "PARTIAL" | "ADVANCE" {
  if (balanceBefore <= 0) return "ADVANCE";
  if (amount < balanceBefore) return "PARTIAL";
  if (amount === balanceBefore) return "FULL";
  return "ADVANCE";
}

/** Lease status for a given date. */
export function leaseStatusOn(lease: { startDate: Date; endDate: Date | null; status: string }, today: Date): string {
  if (["TERMINATED", "RENEWED"].includes(lease.status)) return lease.status;
  if (lease.startDate > today) return "UPCOMING";
  if (lease.endDate && lease.endDate < today) return "ENDED";
  return "ACTIVE";
}
