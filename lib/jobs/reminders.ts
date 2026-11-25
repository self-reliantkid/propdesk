// Scheduled reminders: rent due, rent overdue, lease expiry, insurance renewal, inspections and
// preventive maintenance. Lead times come from the organisation settings. Every reminder has a
// dedupe key, so the job can run any number of times a day without sending duplicates.
import { prisma, scopedDb } from "../db";
import { addDays, diffDays, formatDate } from "../dates";
import { formatMoneyPlain } from "../money";
import { leaseBalances } from "../services/rent-overview";
import { notify, staffFor } from "../notify";
import { OPEN_JOB_STATUSES } from "../constants";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export type ReminderCounts = Record<string, number>;

export async function runReminders(orgId: string, today: Date): Promise<ReminderCounts> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
  const db = scopedDb(orgId);
  const money = (v: number) => formatMoneyPlain(v, org.currency);
  const date = (d: Date) => formatDate(d, org.dateFormat);
  const counts: ReminderCounts = { rentDue: 0, overdue: 0, leaseExpiry: 0, insurance: 0, inspections: 0, maintenance: 0 };
  const financeStaff = await staffFor(orgId, { finance: true });
  const sent = (r: { status: string }[]) => r.some((x) => x.status !== "DUPLICATE");

  // ---- Rent ----
  const rows = (await leaseBalances(db, today)).filter((r) => r.status === "ACTIVE");
  const dueSoon = org.rentReminderDays > 0 ? rows.filter((r) => r.nextDue && r.overdueAmount === 0 && diffDays(r.nextDue.dueDate, today) <= org.rentReminderDays) : [];
  const overdue = rows.filter((r) => r.overdueAmount > 0);

  if (org.remindTenants) {
    for (const r of dueSoon) {
      const res = await notify({
        orgId,
        type: "RENT_DUE",
        title: `Rent reminder from ${org.name}`,
        body: `Dear ${r.tenantName},\nThis is a reminder that rent of ${money(r.nextDue!.amount)} for ${r.propertyName}, unit ${r.unitNumber} is due on ${date(r.nextDue!.dueDate)}.\nThank you.`,
        dedupeKey: `rent-due:${r.leaseId}:${iso(r.nextDue!.dueDate)}`,
        external: { email: r.tenantEmail, phone: r.tenantPhone, textBody: `${org.name}: rent of ${money(r.nextDue!.amount)} for unit ${r.unitNumber} is due on ${date(r.nextDue!.dueDate)}.` },
      });
      if (sent(res)) counts.rentDue++;
    }
    for (const r of overdue) {
      const step = Math.floor(r.daysOverdue / Math.max(1, org.overdueReminderEvery));
      const res = await notify({
        orgId,
        type: "RENT_OVERDUE",
        title: `Overdue rent – ${org.name}`,
        body: `Dear ${r.tenantName},\nOur records show ${money(r.overdueAmount)} of rent for ${r.propertyName}, unit ${r.unitNumber} is overdue (oldest due ${date(r.oldestUnpaidDue!)}, ${r.daysOverdue} days ago). Please pay as soon as possible or contact us.\nIf you have already paid, please ignore this message.`,
        dedupeKey: `overdue:${r.leaseId}:${iso(r.oldestUnpaidDue!)}:${step}`,
        external: { email: r.tenantEmail, phone: r.tenantPhone, textBody: `${org.name}: rent of ${money(r.overdueAmount)} for unit ${r.unitNumber} is ${r.daysOverdue} days overdue. Please pay or contact us.` },
      });
      if (sent(res)) counts.overdue++;
    }
  }

  // staff digests
  if (dueSoon.length) {
    const total = dueSoon.reduce((s, r) => s + r.nextDue!.amount, 0);
    const res = await notify({
      orgId,
      type: "RENT_DUE",
      title: `${dueSoon.length} rent payment${dueSoon.length > 1 ? "s" : ""} due in the next ${org.rentReminderDays} days (${money(total)})`,
      body: dueSoon.map((r) => `${r.tenantName} – ${r.propertyName} ${r.unitNumber}: ${money(r.nextDue!.amount)} due ${date(r.nextDue!.dueDate)}`).join("\n"),
      link: "/rent?view=balances",
      dedupeKey: `digest:rent-due:${iso(today)}`,
      userIds: financeStaff,
    });
    if (sent(res) && !org.remindTenants) counts.rentDue += dueSoon.length;
  }
  if (overdue.length) {
    const every = Math.max(1, org.overdueReminderEvery);
    const bucket = Math.floor(today.getTime() / 86_400_000 / every);
    const total = overdue.reduce((s, r) => s + r.overdueAmount, 0);
    const res = await notify({
      orgId,
      type: "RENT_OVERDUE",
      title: `${overdue.length} tenant${overdue.length > 1 ? "s are" : " is"} late with rent (${money(total)} overdue)`,
      body: overdue
        .sort((a, b) => b.daysOverdue - a.daysOverdue)
        .map((r) => `${r.tenantName} – ${r.propertyName} ${r.unitNumber}: ${money(r.overdueAmount)}, ${r.daysOverdue} days late`)
        .join("\n"),
      link: "/rent",
      dedupeKey: `digest:overdue:${bucket}`,
      userIds: financeStaff,
    });
    if (sent(res) && !org.remindTenants) counts.overdue += overdue.length;
  }

  // ---- Lease expiry ----
  const ending = await db.lease.findMany({
    where: { status: "ACTIVE", endDate: { gte: today, lte: addDays(today, org.leaseExpiryDays) }, renewedBy: null },
    include: { tenant: true, unit: { include: { property: { select: { id: true, name: true } } } } },
  });
  for (const l of ending) {
    const days = diffDays(l.endDate!, today);
    const stage = days <= 7 ? "final" : "first";
    const where = `${l.unit.property.name}, unit ${l.unit.unitNumber}`;
    const res = await notify({
      orgId,
      type: "LEASE_EXPIRY",
      title: `Lease ends in ${days} day${days === 1 ? "" : "s"}: ${l.tenant.fullName} (${where})`,
      body: `The lease for ${l.tenant.fullName} at ${where} ends on ${date(l.endDate!)}. Renew it or plan for the unit to become vacant.`,
      link: `/leases/${l.id}`,
      dedupeKey: `lease-expiry:${l.id}:${iso(l.endDate!)}:${stage}`,
      userIds: financeStaff,
    });
    if (sent(res)) counts.leaseExpiry++;
    if (org.remindTenants && stage === "first") {
      await notify({
        orgId,
        type: "LEASE_EXPIRY",
        title: `Your lease with ${org.name} ends on ${date(l.endDate!)}`,
        body: `Dear ${l.tenant.fullName},\nYour lease for ${where} ends on ${date(l.endDate!)}. Please contact us if you would like to renew.`,
        dedupeKey: `lease-expiry:${l.id}:${iso(l.endDate!)}:tenant`,
        external: { email: l.tenant.email, phone: l.tenant.phone },
      });
    }
  }

  // ---- Insurance renewals (including ones already past, until the date is updated) ----
  const insured = await db.property.findMany({
    where: { archived: false, insuranceRenewalDate: { not: null, lte: addDays(today, org.insuranceReminderDays) } },
    select: { id: true, name: true, insuranceRenewalDate: true, insuranceProvider: true, insurancePolicyNo: true },
  });
  for (const p of insured) {
    const days = diffDays(p.insuranceRenewalDate!, today);
    const res = await notify({
      orgId,
      type: "INSURANCE_RENEWAL",
      title: days >= 0 ? `Insurance for ${p.name} renews in ${days} day${days === 1 ? "" : "s"}` : `Insurance for ${p.name} expired ${-days} days ago`,
      body: `Renewal date: ${date(p.insuranceRenewalDate!)}${p.insuranceProvider ? `. Insurer: ${p.insuranceProvider}` : ""}${p.insurancePolicyNo ? `, policy ${p.insurancePolicyNo}` : ""}. Update the renewal date on the property once renewed.`,
      link: `/properties/${p.id}`,
      dedupeKey: `insurance:${p.id}:${iso(p.insuranceRenewalDate!)}:${days < 0 ? "late" : "due"}`,
      userIds: financeStaff,
    });
    if (sent(res)) counts.insurance++;
  }

  // ---- Inspections ----
  const inspections = await db.inspection.findMany({
    where: { status: { in: ["SCHEDULED", "DRAFT"] }, scheduledFor: { not: null, lte: addDays(today, org.inspectionReminderDays) } },
    include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } },
  });
  for (const i of inspections) {
    const days = diffDays(i.scheduledFor!, today);
    const res = await notify({
      orgId,
      type: "INSPECTION_DUE",
      title: days >= 0 ? `Inspection due ${days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}: ${i.title}` : `Inspection overdue: ${i.title}`,
      body: `${i.title} at ${i.property.name}${i.unit ? `, unit ${i.unit.unitNumber}` : ""} is scheduled for ${date(i.scheduledFor!)}.`,
      link: `/inspections/${i.id}`,
      dedupeKey: `inspection:${i.id}:${iso(i.scheduledFor!)}:${days < 0 ? "late" : "due"}`,
      userIds: await staffFor(orgId, { propertyId: i.propertyId, extra: [i.inspectorId] }),
    });
    if (sent(res)) counts.inspections++;
  }

  // ---- Preventive / scheduled repairs with a due date ----
  const jobs = await db.maintenanceJob.findMany({
    where: { status: { in: OPEN_JOB_STATUSES }, dueDate: { not: null, lte: addDays(today, org.inspectionReminderDays) } },
    include: { property: { select: { name: true } } },
  });
  for (const j of jobs) {
    const days = diffDays(j.dueDate!, today);
    const res = await notify({
      orgId,
      type: "MAINTENANCE_DUE",
      title: days >= 0 ? `Repair due ${days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}: ${j.title}` : `Repair overdue: ${j.title}`,
      body: `${j.reference} ${j.title} at ${j.property.name} is due on ${date(j.dueDate!)}.`,
      link: `/maintenance/${j.id}`,
      dedupeKey: `job-due:${j.id}:${iso(j.dueDate!)}:${days < 0 ? "late" : "due"}`,
      userIds: await staffFor(orgId, { propertyId: j.propertyId, extra: [j.assignedUserId] }),
    });
    if (sent(res)) counts.maintenance++;
  }
  return counts;
}
