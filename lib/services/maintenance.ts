import type { ScopedDb } from "../db";

/** Next human-friendly job reference, e.g. MJ-0042. */
export async function nextJobReference(db: ScopedDb): Promise<string> {
  const last = await db.maintenanceJob.findFirst({ orderBy: { createdAt: "desc" }, select: { reference: true } });
  const count = await db.maintenanceJob.count();
  const lastNo = last ? Number(last.reference.replace(/\D/g, "")) || 0 : 0;
  return `MJ-${String(Math.max(lastNo, count) + 1).padStart(4, "0")}`;
}

export async function createJob(
  db: ScopedDb,
  orgId: string,
  data: {
    propertyId: string;
    unitId?: string | null;
    categoryId?: string | null;
    title: string;
    description: string;
    defectType?: string | null;
    location?: string | null;
    urgency: string;
    source?: string;
    reportedByName?: string | null;
    reportedById?: string | null;
    reportedAt?: Date;
    contractorId?: string | null;
    assignedUserId?: string | null;
    estimatedCost?: number | null;
    dueDate?: Date | null;
    scheduleId?: string | null;
    tenantId?: string | null;
  },
  userId?: string | null,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = await nextJobReference(db);
    try {
      const job = await db.maintenanceJob.create({ data: { ...data, organizationId: orgId, reference } });
      await db.maintenanceUpdate.create({ data: { organizationId: orgId, jobId: job.id, userId: userId ?? null, toStatus: "REPORTED", note: "Repair logged" } });
      return job;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002" && attempt < 4) continue;
      throw e;
    }
  }
  throw new Error("Could not allocate a job reference");
}

/**
 * Completed repairs with an actual cost automatically appear as a "Repairs" expense against
 * the property, so profit figures always include repair spending. Updating the cost updates
 * the expense; cancelling/reopening removes it.
 */
export async function syncJobExpense(db: ScopedDb, orgId: string, jobId: string) {
  const job = await db.maintenanceJob.findUnique({ where: { id: jobId }, include: { expense: true, contractor: { select: { name: true } } } });
  if (!job) return null;
  const done = job.status === "COMPLETED" || job.status === "CLOSED";
  if (done && job.actualCost && job.actualCost > 0) {
    const data = {
      propertyId: job.propertyId,
      unitId: job.unitId,
      category: "REPAIR",
      description: `Repair ${job.reference}: ${job.title}`,
      amount: job.actualCost,
      date: job.completedAt ?? new Date(),
      vendor: job.contractor?.name ?? null,
      reference: job.reference,
    };
    if (job.expense) return db.expense.update({ where: { id: job.expense.id }, data });
    return db.expense.create({ data: { ...data, organizationId: orgId, maintenanceJobId: job.id } });
  }
  if (job.expense) await db.expense.delete({ where: { id: job.expense.id } });
  return null;
}
