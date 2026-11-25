// The daily job run for one organisation: keep rent charges and lease statuses up to date,
// create preventive tasks, then send reminders. Each step is idempotent, so the run can be
// repeated safely (e.g. by the worker on start-up and from the "Run now" button).
import { prisma, scopedDb } from "../db";
import { todayIn, formatDate } from "../dates";
import { chargeHorizon, refreshLeaseStatus, syncLeaseCharges } from "../services/leases";
import { generatePreventiveTasks } from "../services/preventive";
import { notify, staffFor } from "../notify";
import { runReminders, type ReminderCounts } from "./reminders";

export type DailyResult = {
  orgId: string;
  today: string;
  chargesCreated: number;
  leaseStatusChanges: number;
  unitsFreed: number;
  preventiveCreated: number;
  reminders: ReminderCounts;
  errors: string[];
};

export async function runDailyJobs(orgId: string): Promise<DailyResult> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
  const db = scopedDb(orgId);
  const today = todayIn(org.timezone);
  const result: DailyResult = { orgId, today: today.toISOString().slice(0, 10), chargesCreated: 0, leaseStatusChanges: 0, unitsFreed: 0, preventiveCreated: 0, reminders: {}, errors: [] };
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      console.error(`[daily:${org.slug}] ${name} failed`, e);
      result.errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  await step("lease statuses", async () => {
    // Repair leases renewed early under the old rule (marked RENEWED while still in their term).
    await db.lease.updateMany({ where: { status: "RENEWED", startDate: { lte: today }, endDate: { gte: today } }, data: { status: "ACTIVE" } });
    const leases = await db.lease.findMany({ where: { status: { in: ["UPCOMING", "ACTIVE"] } } });
    for (const l of leases) {
      const next = await refreshLeaseStatus(db, l, today);
      if (next !== l.status) result.leaseStatusChanges++;
    }
    // Leases terminated with a future end date free their unit once that date has passed.
    const ended = await db.lease.findMany({ where: { status: { in: ["TERMINATED", "ENDED", "RENEWED"] }, endDate: { lt: today }, unit: { status: "OCCUPIED" } }, select: { unitId: true } });
    for (const unitId of new Set(ended.map((l) => l.unitId))) {
      const active = await db.lease.count({ where: { unitId, status: "ACTIVE" } });
      if (!active) {
        await db.unit.update({ where: { id: unitId }, data: { status: "VACANT" } });
        result.unitsFreed++;
      }
    }
  });

  await step("rent charges", async () => {
    const through = chargeHorizon(today, org.rentReminderDays + 7);
    const leases = await db.lease.findMany({ where: { status: { in: ["ACTIVE", "UPCOMING"] } } });
    for (const l of leases) result.chargesCreated += await syncLeaseCharges(db, l, through);
  });

  await step("preventive maintenance", async () => {
    const created = await generatePreventiveTasks(db, orgId, today);
    result.preventiveCreated = created.length;
    for (const c of created) {
      await notify({
        orgId,
        type: c.kind === "INSPECTION" ? "INSPECTION_DUE" : "MAINTENANCE_DUE",
        title: `Scheduled ${c.kind === "INSPECTION" ? "inspection" : "maintenance"} created: ${c.title}`,
        body: `Due on ${formatDate(c.dueDate, org.dateFormat)}. Created automatically from the preventive maintenance plan.`,
        link: c.kind === "INSPECTION" ? `/inspections/${c.id}` : `/maintenance/${c.id}`,
        dedupeKey: `preventive:${c.id}`,
        userIds: await staffFor(orgId, { propertyId: c.propertyId }),
        inAppOnly: true,
      });
    }
  });

  await step("reminders", async () => {
    result.reminders = await runReminders(orgId, today);
  });

  await prisma.organization.update({ where: { id: orgId }, data: { lastDailyRunAt: new Date() } });
  return result;
}

export async function runDailyJobsForAll() {
  const orgs = await prisma.organization.findMany({ where: { active: true }, select: { id: true } });
  const results: DailyResult[] = [];
  for (const o of orgs) results.push(await runDailyJobs(o.id));
  return results;
}
