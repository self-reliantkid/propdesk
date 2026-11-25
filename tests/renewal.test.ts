import { beforeAll, describe, expect, it } from "vitest";
import { scopedDb } from "@/lib/db";
import { utcDate } from "@/lib/dates";
import { createLeaseRecord, refreshLeaseStatus } from "@/lib/services/leases";
import { tenantUnits } from "@/lib/portal";
import { makeOrg, resetDb } from "./helpers";

// An early renewal: the old lease runs to 31 July 2027 and the new one starts 1 August 2027.
describe("early lease renewal", () => {
  beforeAll(resetDb);

  it("keeps the old lease in force until it ends, then marks it renewed", async () => {
    const { org } = await makeOrg("Renewals");
    const db = scopedDb(org.id);
    const today = utcDate(2026, 10, 25);
    const prop = await db.property.create({ data: { organizationId: org.id, name: "Oak Court", address: "2 Oak Rd", type: "APARTMENT_BLOCK" } });
    const unit = await db.unit.create({ data: { organizationId: org.id, propertyId: prop.id, unitNumber: "B1", status: "VACANT" } });
    const tenant = await db.tenant.create({ data: { organizationId: org.id, fullName: "Renewing Rita", phone: "0240000009" } });
    const old = await createLeaseRecord(db, org.id, { unitId: unit.id, tenantId: tenant.id, startDate: utcDate(2026, 7, 1), endDate: utcDate(2027, 6, 31), rentAmount: 100000, frequency: "MONTHLY" }, today);
    const next = await createLeaseRecord(
      db,
      org.id,
      { unitId: unit.id, tenantId: tenant.id, startDate: utcDate(2027, 7, 1), endDate: utcDate(2028, 6, 31), rentAmount: 110000, frequency: "MONTHLY", previousLeaseId: old.id },
      today,
      { allowOverlapWith: old.id },
    );
    expect(old.status).toBe("ACTIVE");
    expect(next.status).toBe("UPCOMING");

    // While the old lease is in force the tenant can still report repairs for the unit.
    expect((await tenantUnits(db, tenant.id)).map((u) => u.id)).toEqual([unit.id]);
    expect(await refreshLeaseStatus(db, old, today)).toBe("ACTIVE");

    // After its end date the old lease becomes RENEWED (not ENDED) and the new one takes over.
    const later = utcDate(2027, 7, 2);
    expect(await refreshLeaseStatus(db, old, later)).toBe("RENEWED");
    expect(await refreshLeaseStatus(db, next, later)).toBe("ACTIVE");
    expect((await db.unit.findUniqueOrThrow({ where: { id: unit.id } })).status).toBe("OCCUPIED");
  });
});
