// Collects rent figures across all leases for the rent page, dashboard and reports.
import type { ScopedDb } from "../db";
import { summarizeBalance } from "../domain/rent";
import { endOfMonth, startOfMonth } from "../dates";

export type LeaseBalanceRow = {
  leaseId: string;
  tenantId: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string | null;
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitNumber: string;
  status: string;
  balance: number;
  overdueAmount: number;
  daysOverdue: number;
  oldestUnpaidDue: Date | null;
  nextDue: { dueDate: Date; amount: number } | null;
};

export async function leaseBalances(db: ScopedDb, today: Date, opts: { propertyId?: string } = {}): Promise<LeaseBalanceRow[]> {
  const leases = await db.lease.findMany({
    where: {
      ...(opts.propertyId ? { unit: { propertyId: opts.propertyId } } : {}),
      OR: [{ status: { in: ["ACTIVE", "UPCOMING"] } }, { charges: { some: {} } }],
    },
    include: {
      tenant: { select: { id: true, fullName: true, phone: true, email: true } },
      unit: { select: { id: true, unitNumber: true, propertyId: true, property: { select: { name: true } } } },
      charges: { select: { dueDate: true, amount: true } },
      payments: { select: { paidAt: true, amount: true, voided: true } },
    },
  });
  return leases
    .map((l) => {
      const s = summarizeBalance(l.charges, l.payments, today);
      return {
        leaseId: l.id,
        tenantId: l.tenant.id,
        tenantName: l.tenant.fullName,
        tenantPhone: l.tenant.phone,
        tenantEmail: l.tenant.email,
        propertyId: l.unit.propertyId,
        propertyName: l.unit.property.name,
        unitId: l.unit.id,
        unitNumber: l.unit.unitNumber,
        status: l.status,
        balance: s.balance,
        overdueAmount: s.overdueAmount,
        daysOverdue: s.daysOverdue,
        oldestUnpaidDue: s.oldestUnpaidDue,
        nextDue: s.nextDue,
      };
    })
    .filter((r) => ["ACTIVE", "UPCOMING"].includes(r.status) || r.balance !== 0);
}

/** Rent expected (charges due) vs collected (payments received) within a date range. */
export async function rentForPeriod(db: ScopedDb, from: Date, to: Date, opts: { propertyId?: string } = {}) {
  const leaseFilter = opts.propertyId ? { lease: { unit: { propertyId: opts.propertyId } } } : {};
  const [charged, paid] = await Promise.all([
    db.charge.aggregate({ where: { dueDate: { gte: from, lte: to }, ...leaseFilter }, _sum: { amount: true } }),
    db.payment.aggregate({ where: { paidAt: { gte: from, lte: to }, voided: false, ...leaseFilter }, _sum: { amount: true } }),
  ]);
  return { expected: charged._sum.amount ?? 0, collected: paid._sum.amount ?? 0 };
}

export async function rentThisMonth(db: ScopedDb, today: Date) {
  return rentForPeriod(db, startOfMonth(today), endOfMonth(today));
}
