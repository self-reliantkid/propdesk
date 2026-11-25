import { beforeEach, describe, expect, it } from "vitest";
import { prisma, scopedDb } from "@/lib/db";
import { makeOrg, resetDb } from "./helpers";

describe("multi-client data isolation (scopedDb)", () => {
  beforeEach(resetDb);

  it("never returns another organisation's records", async () => {
    const a = await makeOrg("A");
    const b = await makeOrg("B");
    const pa = await scopedDb(a.org.id).property.create({ data: { organizationId: a.org.id, name: "A house", address: "1 A St", type: "HOUSE" } });
    await scopedDb(b.org.id).property.create({ data: { organizationId: b.org.id, name: "B house", address: "1 B St", type: "HOUSE" } });

    const dbB = scopedDb(b.org.id);
    expect((await dbB.property.findMany()).map((p) => p.name)).toEqual(["B house"]);
    expect(await dbB.property.findUnique({ where: { id: pa.id } })).toBeNull();
    expect(await dbB.property.findFirst({ where: { name: "A house" } })).toBeNull();
    expect(await dbB.property.count()).toBe(1);
  });

  it("cannot update or delete another organisation's records", async () => {
    const a = await makeOrg("A");
    const b = await makeOrg("B");
    const pa = await scopedDb(a.org.id).property.create({ data: { organizationId: a.org.id, name: "A house", address: "1 A St", type: "HOUSE" } });
    const dbB = scopedDb(b.org.id);
    await expect(dbB.property.update({ where: { id: pa.id }, data: { name: "hacked" } })).rejects.toThrow();
    await expect(dbB.property.delete({ where: { id: pa.id } })).rejects.toThrow();
    const r = await dbB.property.updateMany({ data: { name: "hacked" } });
    expect(r.count).toBe(0);
    expect((await prisma.property.findUniqueOrThrow({ where: { id: pa.id } })).name).toBe("A house");
  });

  it("forces the organisation id on create, even if code passes a different one", async () => {
    const a = await makeOrg("A");
    const b = await makeOrg("B");
    const p = await scopedDb(a.org.id).property.create({ data: { organizationId: b.org.id, name: "X", address: "Y", type: "HOUSE" } });
    expect(p.organizationId).toBe(a.org.id);
    await scopedDb(a.org.id).unit.createMany({ data: [{ organizationId: b.org.id, propertyId: p.id, unitNumber: "1" }] });
    expect((await prisma.unit.findFirstOrThrow({ where: { propertyId: p.id } })).organizationId).toBe(a.org.id);
  });

  it("scopes aggregates", async () => {
    const a = await makeOrg("A");
    const b = await makeOrg("B");
    for (const o of [a, b]) {
      const p = await scopedDb(o.org.id).property.create({ data: { organizationId: o.org.id, name: "P", address: "Y", type: "HOUSE" } });
      await scopedDb(o.org.id).unit.create({ data: { organizationId: o.org.id, propertyId: p.id, unitNumber: "1", rentAmount: o === a ? 1000 : 5000 } });
    }
    const sum = await scopedDb(a.org.id).unit.aggregate({ _sum: { rentAmount: true } });
    expect(sum._sum.rentAmount).toBe(1000);
  });
});
