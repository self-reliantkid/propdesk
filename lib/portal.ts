// Tenant portal data. Every function takes the signed-in tenant's id and only ever returns or
// changes that tenant's own records.
import type { ScopedDb } from "./db";
import { summarizeBalance } from "./domain/rent";
import { createJob } from "./services/maintenance";

export class PortalError extends Error {}

/** Photos a tenant may see on their own repair requests (never quotes, invoices or receipts). */
export const TENANT_VISIBLE_KINDS = new Set(["PHOTO", "BEFORE_PHOTO", "AFTER_PHOTO"]);

export async function portalSummary(db: ScopedDb, tenantId: string, today: Date) {
  const [tenant, leases, payments, jobs] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { fullName: true, phone: true, email: true } }),
    db.lease.findMany({
      where: { tenantId, status: { in: ["ACTIVE", "UPCOMING"] } },
      include: { unit: { select: { id: true, unitNumber: true, property: { select: { id: true, name: true, address: true } } } }, charges: { select: { dueDate: true, amount: true } }, payments: { select: { paidAt: true, amount: true, voided: true } } },
      orderBy: { startDate: "asc" },
    }),
    db.payment.findMany({ where: { tenantId, voided: false }, orderBy: { paidAt: "desc" }, take: 24, select: { id: true, receiptNo: true, paidAt: true, amount: true, method: true } }),
    db.maintenanceJob.findMany({ where: { tenantId }, orderBy: { reportedAt: "desc" }, take: 20, select: { id: true, reference: true, title: true, status: true, urgency: true, reportedAt: true, completedAt: true } }),
  ]);
  return {
    tenant,
    leases: leases.map((l) => ({
      id: l.id,
      unitId: l.unit.id,
      unit: l.unit.unitNumber,
      property: l.unit.property.name,
      address: l.unit.property.address,
      startDate: l.startDate,
      endDate: l.endDate,
      rentAmount: l.rentAmount,
      frequency: l.frequency,
      status: l.status,
      balance: summarizeBalance(l.charges, l.payments, today),
    })),
    payments,
    jobs,
  };
}

/** Units the tenant currently rents (only these can be named in a repair request). */
export async function tenantUnits(db: ScopedDb, tenantId: string) {
  const leases = await db.lease.findMany({ where: { tenantId, status: "ACTIVE" }, select: { unit: { select: { id: true, unitNumber: true, propertyId: true, property: { select: { name: true } } } } } });
  return leases.map((l) => l.unit);
}

export async function submitRepairRequest(
  db: ScopedDb,
  orgId: string,
  tenant: { id: string; name: string; userId: string },
  input: { unitId: string; title: string; description: string; location?: string | null; urgent: boolean },
) {
  const unit = (await tenantUnits(db, tenant.id)).find((u) => u.id === input.unitId);
  if (!unit) throw new PortalError("You can only report repairs for a unit you are renting.");
  return createJob(
    db,
    orgId,
    {
      propertyId: unit.propertyId,
      unitId: unit.id,
      title: input.title,
      description: input.description,
      location: input.location ?? null,
      urgency: input.urgent ? "HIGH" : "MEDIUM",
      source: "TENANT",
      reportedByName: tenant.name,
      reportedById: tenant.userId,
      tenantId: tenant.id,
    },
    tenant.userId,
  );
}

/** A tenant's own repair request with its status history (internal notes and costs are not included). */
export async function tenantJob(db: ScopedDb, tenantId: string, jobId: string) {
  const job = await db.maintenanceJob.findFirst({
    where: { id: jobId, tenantId },
    select: {
      id: true,
      reference: true,
      title: true,
      description: true,
      location: true,
      status: true,
      urgency: true,
      reportedAt: true,
      completedAt: true,
      property: { select: { name: true } },
      unit: { select: { unitNumber: true } },
      updates: { where: { toStatus: { not: null } }, select: { id: true, createdAt: true, toStatus: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!job) return null;
  const photos = await db.document.findMany({ where: { entityType: "MAINTENANCE", entityId: job.id, kind: { in: [...TENANT_VISIBLE_KINDS] } }, select: { id: true, fileName: true, kind: true } });
  return { ...job, photos };
}
