import { beforeAll, describe, expect, it } from "vitest";
import { prisma, scopedDb } from "@/lib/db";
import { utcDate, addDays } from "@/lib/dates";
import { createLeaseRecord } from "@/lib/services/leases";
import { runReminders } from "@/lib/jobs/reminders";
import { notify } from "@/lib/notify";
import { makeOrg, resetDb } from "./helpers";

const today = utcDate(2026, 5, 15); // 15 June 2026

async function setup() {
  const { org, owner } = await makeOrg("Reminders");
  const db = scopedDb(org.id);
  const manager = await prisma.user.create({ data: { organizationId: org.id, name: "M", email: `m${Date.now()}@t.local`, role: "MANAGER", passwordHash: "x" } });
  const caretaker = await prisma.user.create({ data: { organizationId: org.id, name: "C", email: `c${Date.now()}@t.local`, role: "CARETAKER", passwordHash: "x" } });
  const prop = await db.property.create({ data: { organizationId: org.id, name: "Palm Court", address: "1 Palm Rd", type: "APARTMENT_BLOCK", insuranceRenewalDate: addDays(today, 10) } });
  const [u1, u2] = await Promise.all(
    ["A1", "A2"].map((n) => db.unit.create({ data: { organizationId: org.id, propertyId: prop.id, unitNumber: n, status: "VACANT" } })),
  );
  const t1 = await db.tenant.create({ data: { organizationId: org.id, fullName: "Late Larry", phone: "0240000001", email: "larry@t.local" } });
  const t2 = await db.tenant.create({ data: { organizationId: org.id, fullName: "Ending Esi", phone: "0240000002" } });
  // Larry: started 1 April, paid nothing -> overdue since 1 April
  await createLeaseRecord(db, org.id, { unitId: u1.id, tenantId: t1.id, startDate: utcDate(2026, 3, 1), endDate: utcDate(2027, 2, 31), rentAmount: 100000, frequency: "MONTHLY" }, today);
  // Esi: ends in 20 days, fully paid up
  const l2 = await createLeaseRecord(db, org.id, { unitId: u2.id, tenantId: t2.id, startDate: utcDate(2025, 6, 5), endDate: addDays(today, 20), rentAmount: 50000, frequency: "MONTHLY" }, today);
  const due = await db.charge.aggregate({ where: { leaseId: l2.id }, _sum: { amount: true } });
  await db.payment.create({ data: { organizationId: org.id, leaseId: l2.id, tenantId: t2.id, amount: due._sum.amount!, paidAt: today, method: "CASH", receiptNo: `R-${Date.now()}` } });
  return { org, owner, manager, caretaker, prop };
}

describe("reminders", () => {
  beforeAll(resetDb);

  it("sends overdue, lease expiry and insurance reminders to owners and managers only, once", async () => {
    const { org, owner, manager, caretaker } = await setup();
    const first = await runReminders(org.id, today);
    expect(first.overdue).toBe(1);
    expect(first.leaseExpiry).toBe(1);
    expect(first.insurance).toBe(1);

    const inApp = await prisma.notification.findMany({ where: { organizationId: org.id, channel: "IN_APP" } });
    expect(new Set(inApp.map((n) => n.userId))).toEqual(new Set([owner.id, manager.id]));
    expect(inApp.some((n) => n.userId === caretaker.id)).toBe(false);
    expect(inApp.find((n) => n.type === "RENT_OVERDUE")?.title).toMatch(/1 tenant is late/);

    // emails are attempted and logged as SKIPPED because SMTP is not configured in tests
    const emails = await prisma.notification.findMany({ where: { organizationId: org.id, channel: "EMAIL" } });
    expect(emails.length).toBeGreaterThan(0);
    expect(emails.every((e) => e.status === "SKIPPED" && e.error)).toBe(true);

    // tenants are not contacted unless the organisation turns it on
    expect(await prisma.notification.count({ where: { organizationId: org.id, userId: null } })).toBe(0);

    const before = await prisma.notification.count({ where: { organizationId: org.id } });
    const second = await runReminders(org.id, today);
    expect(Object.values(second).every((v) => v === 0)).toBe(true);
    expect(await prisma.notification.count({ where: { organizationId: org.id } })).toBe(before);
  });

  it("contacts tenants by email and SMS when enabled, logging every attempt", async () => {
    const { org } = await setup();
    await prisma.organization.update({ where: { id: org.id }, data: { remindTenants: true } });
    await runReminders(org.id, today);
    const ext = await prisma.notification.findMany({ where: { organizationId: org.id, userId: null } });
    const larry = ext.filter((n) => n.type === "RENT_OVERDUE");
    expect(larry.map((n) => n.channel).sort()).toEqual(["EMAIL", "SMS"]);
    expect(larry.find((n) => n.channel === "SMS")).toMatchObject({ recipient: "0240000001", status: "SKIPPED" });
    expect(ext.some((n) => n.type === "LEASE_EXPIRY" && n.channel === "SMS" && n.recipient === "0240000002")).toBe(true);
  });

  it("deduplicates by key and delivers through a configured provider", async () => {
    const { org, owner } = await makeOrg("Dedupe");
    process.env.SMS_PROVIDER = "console";
    try {
      const a = await notify({ orgId: org.id, type: "SYSTEM", title: "Hi", body: "x", dedupeKey: "k1", userIds: [owner.id], external: { phone: "0200000000" } });
      const b = await notify({ orgId: org.id, type: "SYSTEM", title: "Hi", body: "x", dedupeKey: "k1", userIds: [owner.id], external: { phone: "0200000000" } });
      expect(a.find((o) => o.channel === "SMS")?.status).toBe("SENT");
      expect(b.every((o) => o.status === "DUPLICATE")).toBe(true);
    } finally {
      delete process.env.SMS_PROVIDER;
    }
  });
});
