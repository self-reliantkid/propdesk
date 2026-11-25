import { beforeAll, describe, expect, it } from "vitest";
import { prisma, scopedDb } from "@/lib/db";
import { utcDate } from "@/lib/dates";
import { createLeaseRecord } from "@/lib/services/leases";
import { portalSummary, submitRepairRequest, tenantJob, tenantUnits, TENANT_VISIBLE_KINDS, PortalError } from "@/lib/portal";
import { can, PERMISSIONS } from "@/lib/permissions";
import { makeOrg, resetDb } from "./helpers";

const today = utcDate(2026, 4, 10);

describe("tenant portal", () => {
  let orgId: string;
  let db: ReturnType<typeof scopedDb>;
  let ama: { id: string; userId: string };
  let kofi: { id: string; userId: string };
  let amaUnit: string;
  let kofiUnit: string;
  beforeAll(async () => {
    await resetDb();
    const { org } = await makeOrg("Portal");
    orgId = org.id;
    db = scopedDb(org.id);
    const p = await db.property.create({ data: { organizationId: org.id, name: "Palm", address: "x", type: "HOUSE" } });
    const [u1, u2] = await Promise.all(["1", "2"].map((n) => db.unit.create({ data: { organizationId: org.id, propertyId: p.id, unitNumber: n } })));
    amaUnit = u1.id;
    kofiUnit = u2.id;
    const mk = async (name: string, unitId: string) => {
      const t = await db.tenant.create({ data: { organizationId: org.id, fullName: name, phone: name } });
      const u = await prisma.user.create({ data: { organizationId: org.id, email: `${name}${Date.now()}@t.local`, name, role: "TENANT", tenantId: t.id, passwordHash: "x" } });
      const l = await createLeaseRecord(db, org.id, { unitId, tenantId: t.id, startDate: utcDate(2026, 0, 1), endDate: null, rentAmount: 100000, frequency: "MONTHLY" }, today);
      await db.payment.create({ data: { organizationId: org.id, leaseId: l.id, tenantId: t.id, amount: 100000, paidAt: utcDate(2026, 0, 2), method: "CASH", receiptNo: `R-${name}` } });
      return { id: t.id, userId: u.id };
    };
    ama = await mk("Ama", u1.id);
    kofi = await mk("Kofi", u2.id);
  });

  it("tenants have no staff permissions", () => {
    for (const p of PERMISSIONS.filter((x) => x !== "portal.use")) expect(can("TENANT", p)).toBe(false);
  });

  it("shows a tenant only their own lease, balance and receipts", async () => {
    const s = await portalSummary(db, ama.id, today);
    expect(s.leases).toHaveLength(1);
    expect(s.leases[0].unitId).toBe(amaUnit);
    expect(s.payments.map((p) => p.receiptNo)).toEqual(["R-Ama"]);
    expect(s.leases[0].balance.overdueAmount).toBe(400000); // Jan..May due (5 x 1,000), Jan paid
  });

  it("only lets a tenant report repairs for a unit they rent, and only see their own requests", async () => {
    expect((await tenantUnits(db, ama.id)).map((u) => u.id)).toEqual([amaUnit]);
    await expect(submitRepairRequest(db, orgId, { id: ama.id, name: "Ama", userId: ama.userId }, { unitId: kofiUnit, title: "x", description: "y", urgent: false })).rejects.toBeInstanceOf(PortalError);
    const job = await submitRepairRequest(db, orgId, { id: ama.id, name: "Ama", userId: ama.userId }, { unitId: amaUnit, title: "Leaking tap", description: "Kitchen", urgent: true });
    expect(job).toMatchObject({ source: "TENANT", tenantId: ama.id, urgency: "HIGH", unitId: amaUnit });
    expect(await tenantJob(db, ama.id, job.id)).not.toBeNull();
    expect(await tenantJob(db, kofi.id, job.id)).toBeNull();
    // staff-only attachments are never shown to tenants
    await db.document.create({ data: { organizationId: orgId, entityType: "MAINTENANCE", entityId: job.id, kind: "QUOTATION", fileName: "q.pdf", storedName: `q${Date.now()}.pdf`, mimeType: "application/pdf", size: 1 } });
    expect((await tenantJob(db, ama.id, job.id))!.photos).toHaveLength(0);
    expect(TENANT_VISIBLE_KINDS.has("INVOICE")).toBe(false);
  });
});
