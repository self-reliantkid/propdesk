// Database operations around leases and rent charges, shared by server actions and the worker.
import type { ScopedDb } from "../db";
import { rentPeriods, summarizeBalance, leaseStatusOn } from "../domain/rent";
import { addDays, endOfMonth } from "../dates";

type LeaseRow = { id: string; organizationId: string; startDate: Date; endDate: Date | null; rentAmount: number; frequency: string; status: string };

/** Charges are generated up to the end of the current month or `lookaheadDays` ahead, whichever is later. */
export function chargeHorizon(today: Date, lookaheadDays = 7) {
  const a = endOfMonth(today);
  const b = addDays(today, lookaheadDays);
  return a > b ? a : b;
}

/**
 * Creates any missing rent charges for the lease up to `through`. Idempotent: existing charges
 * (unique per lease + period start) are never duplicated or changed.
 */
export async function syncLeaseCharges(db: ScopedDb, lease: LeaseRow, through: Date): Promise<number> {
  if (lease.status === "RENEWED" || lease.status === "TERMINATED") {
    // renewed/terminated leases stop at their end date
    if (!lease.endDate) return 0;
  }
  const periods = rentPeriods(lease, through);
  if (!periods.length) return 0;
  const existing = await db.charge.findMany({ where: { leaseId: lease.id, type: "RENT" }, select: { periodStart: true } });
  const have = new Set(existing.map((c) => c.periodStart.getTime()));
  const missing = periods.filter((p) => !have.has(p.periodStart.getTime()));
  if (!missing.length) return 0;
  await db.charge.createMany({
    data: missing.map((p) => ({ ...p, leaseId: lease.id, type: "RENT", organizationId: lease.organizationId })),
  });
  return missing.length;
}

/** Updates lease status (UPCOMING → ACTIVE → ENDED) and unit occupancy according to dates. */
export async function refreshLeaseStatus(db: ScopedDb, lease: LeaseRow & { unitId: string }, today: Date) {
  let next = leaseStatusOn(lease, today);
  // A lease that ran to its end date and was followed by a renewal is recorded as RENEWED.
  if (next === "ENDED" && (await db.lease.count({ where: { previousLeaseId: lease.id } }))) next = "RENEWED";
  if (next !== lease.status) {
    await db.lease.update({ where: { id: lease.id }, data: { status: next } });
    if (next === "ACTIVE") await db.unit.update({ where: { id: lease.unitId }, data: { status: "OCCUPIED" } });
    if (next === "ENDED") {
      const other = await db.lease.count({ where: { unitId: lease.unitId, status: "ACTIVE", id: { not: lease.id } } });
      if (!other) await db.unit.update({ where: { id: lease.unitId }, data: { status: "VACANT" } });
    }
  }
  return next;
}

export async function leaseBalance(db: ScopedDb, leaseId: string, today: Date) {
  const [charges, payments] = await Promise.all([
    db.charge.findMany({ where: { leaseId } }),
    db.payment.findMany({ where: { leaseId } }),
  ]);
  return summarizeBalance(charges, payments, today);
}

/** Balances for many leases in two queries. */
export async function balancesForLeases(db: ScopedDb, leaseIds: string[], today: Date) {
  if (!leaseIds.length) return new Map<string, ReturnType<typeof summarizeBalance>>();
  const [charges, payments] = await Promise.all([
    db.charge.findMany({ where: { leaseId: { in: leaseIds } }, select: { leaseId: true, dueDate: true, amount: true } }),
    db.payment.findMany({ where: { leaseId: { in: leaseIds } }, select: { leaseId: true, paidAt: true, amount: true, voided: true } }),
  ]);
  const map = new Map<string, ReturnType<typeof summarizeBalance>>();
  for (const id of leaseIds) {
    map.set(
      id,
      summarizeBalance(
        charges.filter((c) => c.leaseId === id),
        payments.filter((p) => p.leaseId === id),
        today,
      ),
    );
  }
  return map;
}

export class LeaseConflictError extends Error {}

/** Finds a lease on the unit that overlaps the given dates. */
export async function findOverlappingLease(db: ScopedDb, unitId: string, start: Date, end: Date | null, excludeId?: string) {
  return db.lease.findFirst({
    where: {
      unitId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      status: { in: ["ACTIVE", "UPCOMING"] },
      startDate: end ? { lte: end } : undefined,
      OR: [{ endDate: null }, { endDate: { gte: start } }],
    },
    include: { tenant: { select: { fullName: true } } },
  });
}

/** Creates a lease, updates unit status and generates the rent charges due so far. */
export async function createLeaseRecord(
  db: ScopedDb,
  orgId: string,
  input: {
    unitId: string;
    tenantId: string;
    startDate: Date;
    endDate: Date | null;
    rentAmount: number;
    frequency: string;
    depositAmount?: number | null;
    advanceMonths?: number | null;
    notes?: string | null;
    previousLeaseId?: string | null;
  },
  today: Date,
  opts: { allowOverlapWith?: string; generateCharges?: boolean } = {},
) {
  const clash = await findOverlappingLease(db, input.unitId, input.startDate, input.endDate, opts.allowOverlapWith);
  if (clash) throw new LeaseConflictError(`This unit already has a lease with ${clash.tenant.fullName} for those dates.`);
  const status = leaseStatusOn({ startDate: input.startDate, endDate: input.endDate, status: "ACTIVE" }, today);
  const lease = await db.lease.create({
    data: {
      organizationId: orgId,
      unitId: input.unitId,
      tenantId: input.tenantId,
      startDate: input.startDate,
      endDate: input.endDate,
      rentAmount: input.rentAmount,
      frequency: input.frequency,
      depositAmount: input.depositAmount ?? 0,
      depositStatus: input.depositAmount ? "HELD" : "NONE",
      advanceMonths: input.advanceMonths ?? 0,
      notes: input.notes ?? null,
      previousLeaseId: input.previousLeaseId ?? null,
      status,
    },
  });
  if (status === "ACTIVE") await db.unit.update({ where: { id: input.unitId }, data: { status: "OCCUPIED" } });
  if (opts.generateCharges !== false) await syncLeaseCharges(db, lease, chargeHorizon(today));
  return lease;
}

/** Ends a lease early: removes rent charges due after the end date and frees the unit. */
export async function terminateLeaseRecord(db: ScopedDb, leaseId: string, endDate: Date, reason: string | null, today: Date) {
  const lease = await db.lease.findUniqueOrThrow({ where: { id: leaseId } });
  await db.charge.deleteMany({ where: { leaseId, type: "RENT", periodStart: { gt: endDate } } });
  // Pro-rate the period containing the end date
  const current = await db.charge.findFirst({ where: { leaseId, type: "RENT", periodStart: { lte: endDate }, periodEnd: { gt: endDate } } });
  if (current) {
    const p = rentPeriods({ ...lease, endDate }, endDate).find((x) => x.periodStart.getTime() === current.periodStart.getTime());
    if (p) await db.charge.update({ where: { id: current.id }, data: { periodEnd: p.periodEnd, amount: p.amount, description: p.description } });
  }
  const updated = await db.lease.update({
    where: { id: leaseId },
    data: { status: "TERMINATED", endDate, terminatedAt: endDate, terminationReason: reason },
  });
  if (endDate <= today) {
    const other = await db.lease.count({ where: { unitId: lease.unitId, status: "ACTIVE", id: { not: leaseId } } });
    if (!other) await db.unit.update({ where: { id: lease.unitId }, data: { status: "VACANT" } });
  }
  return updated;
}
