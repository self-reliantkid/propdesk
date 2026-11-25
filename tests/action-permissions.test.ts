// Calls the real server actions as each role to prove permissions are enforced on the server,
// not only hidden in the UI. Only the session lookup and Next.js runtime helpers are mocked.
import { beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as null | { user: { id: string; sessionVersion: number } } }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => session.current, signOut: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }), cookies: async () => ({ get: () => undefined }) }));

import { prisma, scopedDb } from "@/lib/db";
import { createProperty, deleteProperty } from "@/app/(app)/properties/actions";
import { recordPaymentAction } from "@/app/(app)/rent/actions";
import { saveExpense } from "@/app/(app)/expenses/actions";
import { createUser } from "@/app/(app)/settings/users/actions";
import { createJobAction } from "@/app/(app)/maintenance/actions";
import { makeOrg, resetDb } from "./helpers";

const DENIED = /permission|not allowed|access/i;

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}
const empty = { ok: false } as never;

async function signInAs(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  session.current = { user: { id: u.id, sessionVersion: u.sessionVersion } };
}

describe("server actions enforce permissions", () => {
  let ids: { owner: string; manager: string; caretaker: string; assigned: string; other: string; lease: string; foreignProperty: string };

  beforeAll(async () => {
    await resetDb();
    const { org, owner } = await makeOrg("Perms");
    const db = scopedDb(org.id);
    const mk = (role: string) => prisma.user.create({ data: { organizationId: org.id, name: role, email: `${role.toLowerCase()}${Date.now()}@t.local`, role, passwordHash: "x" } });
    const [manager, caretaker] = [await mk("MANAGER"), await mk("CARETAKER")];
    const assigned = await db.property.create({ data: { organizationId: org.id, name: "Assigned", address: "1 Rd", type: "HOUSE" } });
    const other = await db.property.create({ data: { organizationId: org.id, name: "Not assigned", address: "2 Rd", type: "HOUSE" } });
    await db.propertyAssignment.create({ data: { organizationId: org.id, userId: caretaker.id, propertyId: assigned.id } });
    const unit = await db.unit.create({ data: { organizationId: org.id, propertyId: assigned.id, unitNumber: "1" } });
    const tenant = await db.tenant.create({ data: { organizationId: org.id, fullName: "T", phone: "0240000000" } });
    const lease = await db.lease.create({ data: { organizationId: org.id, unitId: unit.id, tenantId: tenant.id, startDate: new Date("2026-01-01"), rentAmount: 100000, frequency: "MONTHLY" } });
    const { org: org2 } = await makeOrg("Other client");
    const foreign = await prisma.property.create({ data: { organizationId: org2.id, name: "Someone else's", address: "3 Rd", type: "HOUSE" } });
    ids = { owner: owner.id, manager: manager.id, caretaker: caretaker.id, assigned: assigned.id, other: other.id, lease: lease.id, foreignProperty: foreign.id };
  });

  it("rejects every action when nobody is signed in", async () => {
    session.current = null;
    const r = await createProperty(empty, form({ name: "X", address: "Y", type: "HOUSE" }));
    expect(r.ok).toBe(false);
  });

  it("caretaker cannot add properties, record rent, add expenses or manage users", async () => {
    await signInAs(ids.caretaker);
    const results = [
      await createProperty(empty, form({ name: "X", address: "Y", type: "HOUSE", plannedUnits: "1" })),
      await recordPaymentAction(empty, form({ leaseId: ids.lease, amount: "100", paidAt: "2026-02-01", method: "CASH" })),
      await saveExpense(null, empty, form({ propertyId: ids.assigned, category: "OTHER", description: "x", amount: "10", date: "2026-02-01" })),
      await createUser(empty, form({ name: "Z", email: "z@t.local", role: "OWNER", password: "LongPassword123" })),
    ];
    for (const r of results) {
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(DENIED);
    }
    expect(await prisma.property.count({ where: { name: "X" } })).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.user.count({ where: { email: "z@t.local" } })).toBe(0);
  });

  it("caretaker can log repairs only on assigned properties", async () => {
    await signInAs(ids.caretaker);
    const base = { title: "Leak", description: "Dripping", urgency: "MEDIUM", reportedAt: "2026-02-01" };
    const denied = await createJobAction(empty, form({ ...base, propertyId: ids.other }));
    expect(denied.ok).toBe(false);
    const allowed = await createJobAction(empty, form({ ...base, propertyId: ids.assigned }));
    expect(allowed.ok).toBe(true);
  });

  it("manager can record rent but cannot manage users or delete properties", async () => {
    await signInAs(ids.manager);
    const pay = await recordPaymentAction(empty, form({ leaseId: ids.lease, amount: "100", paidAt: "2026-02-01", method: "CASH" }));
    expect(pay.ok).toBe(true);
    const user = await createUser(empty, form({ name: "Z", email: "z@t.local", role: "OWNER", password: "LongPassword123" }));
    expect(user.ok).toBe(false);
    expect(user.error).toMatch(DENIED);
    const del = await deleteProperty(ids.other);
    expect(del.ok).toBe(false);
    expect(await prisma.property.count({ where: { id: ids.other } })).toBe(1);
  });

  it("an owner cannot touch another client's records", async () => {
    await signInAs(ids.owner);
    const r = await deleteProperty(ids.foreignProperty);
    expect(r.ok).toBe(false);
    expect(await prisma.property.count({ where: { id: ids.foreignProperty } })).toBe(1);
  });

  it("a disabled account loses access immediately", async () => {
    await signInAs(ids.manager);
    await prisma.user.update({ where: { id: ids.manager }, data: { active: false } });
    const r = await recordPaymentAction(empty, form({ leaseId: ids.lease, amount: "100", paidAt: "2026-02-02", method: "CASH" }));
    expect(r.ok).toBe(false);
  });
});
