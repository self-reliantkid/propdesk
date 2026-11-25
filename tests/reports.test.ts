import { beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { prisma, scopedDb } from "@/lib/db";
import { utcDate } from "@/lib/dates";
import { createLeaseRecord } from "@/lib/services/leases";
import { occupancyReport, parseRange, rentReport, profitReport, allowedKinds } from "@/lib/reports/data";
import { reportsToCsv, reportsToPdf, reportsToXlsx } from "@/lib/reports/render";
import { can } from "@/lib/permissions";
import { makeOrg, resetDb } from "./helpers";

const today = utcDate(2026, 2, 20); // 20 March 2026
let ctx: { orgId: string; db: ReturnType<typeof scopedDb> };
const meta = { org: { name: "Test", currency: "GHS", dateFormat: "dd/MM/yyyy" }, periodLabel: "March 2026", generatedAt: "now" };

beforeAll(async () => {
  await resetDb();
  const { org } = await makeOrg("Reports");
  const db = scopedDb(org.id);
  ctx = { orgId: org.id, db };
  const p = await db.property.create({ data: { organizationId: org.id, name: "=HYPERLINK(evil)", address: "x", type: "HOUSE" } });
  const units = await Promise.all(["1", "2", "3"].map((n) => db.unit.create({ data: { organizationId: org.id, propertyId: p.id, unitNumber: n, rentAmount: 80000 } })));
  const t1 = await db.tenant.create({ data: { organizationId: org.id, fullName: "Ama", phone: "1" } });
  const t2 = await db.tenant.create({ data: { organizationId: org.id, fullName: "Kofi", phone: "2" } });
  const l1 = await createLeaseRecord(db, org.id, { unitId: units[0].id, tenantId: t1.id, startDate: utcDate(2026, 0, 1), endDate: null, rentAmount: 100000, frequency: "MONTHLY" }, today);
  await createLeaseRecord(db, org.id, { unitId: units[1].id, tenantId: t2.id, startDate: utcDate(2026, 2, 1), endDate: null, rentAmount: 50000, frequency: "MONTHLY" }, today);
  // Ama paid Jan + Feb, and half of March, in March
  await db.payment.create({ data: { organizationId: org.id, leaseId: l1.id, tenantId: t1.id, amount: 250000, paidAt: utcDate(2026, 2, 5), method: "CASH", receiptNo: "R1" } });
  await db.expense.create({ data: { organizationId: org.id, propertyId: p.id, category: "REPAIR", description: "Fix", amount: 30000, date: utcDate(2026, 2, 7) } });
});

describe("reports", () => {
  it("parses month and year ranges", () => {
    const m = parseRange(new URLSearchParams("range=month&month=2026-02"), today);
    expect(m.from.toISOString().slice(0, 10)).toBe("2026-02-01");
    expect(m.to.toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(m.label).toBe("February 2026");
    const y = parseRange(new URLSearchParams("range=year&year=2026"), today);
    expect(y.asOf).toEqual(today);
  });

  it("rent report: due, received, arrears per tenant", async () => {
    const r = await rentReport(ctx.db, parseRange(new URLSearchParams("month=2026-03"), today), {});
    const byTenant = Object.fromEntries(r.sections[0].rows.map((x) => [x.tenant, x]));
    expect(byTenant.Ama).toMatchObject({ charged: 100000, paid: 250000, balance: 50000, overdue: 50000 });
    expect(byTenant.Kofi).toMatchObject({ charged: 50000, paid: 0, overdue: 50000 });
    expect(r.summary.find((s) => s.label.startsWith("Rent due"))?.value).toBe(150000);
    expect(r.summary.find((s) => s.label === "Tenants behind on rent")?.value).toBe(2);
    expect(r.sections[1].rows).toHaveLength(1);
  });

  it("occupancy report counts units let on the period end", async () => {
    const r = await occupancyReport(ctx.db, parseRange(new URLSearchParams("month=2026-03"), today), {});
    expect(r.sections[0].totals).toMatchObject({ units: 3, occupied: 2, rate: 67 });
    const feb = await occupancyReport(ctx.db, parseRange(new URLSearchParams("month=2026-02"), today), {});
    expect(feb.sections[0].totals).toMatchObject({ occupied: 1 });
  });

  it("profit report and file formats", async () => {
    const r = await profitReport(ctx.db, parseRange(new URLSearchParams("range=year&year=2026"), today), {});
    expect(r.summary[2].value).toBe(250000 - 30000);
    expect(r.charts[0].series[0].values[2]).toBe(250000);

    const csv = reportsToCsv([r], meta);
    expect(csv).toContain("'=HYPERLINK(evil)"); // formula injection neutralised
    expect(csv).toContain("2500.00");

    const pdf = await reportsToPdf([r], meta, "Yearly report");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await reportsToXlsx([r], meta, "Yearly report")) as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((w) => w.name)).toContain("Profit per property");
    const ws = wb.getWorksheet("Profit per property")!;
    expect(ws.getRow(2).getCell(2).value).toBe(2500);
  });

  it("managers do not get the profit report", () => {
    expect(allowedKinds((p) => can("OWNER", p))).toContain("profit");
    expect(allowedKinds((p) => can("MANAGER", p))).not.toContain("profit");
    expect(allowedKinds((p) => can("CARETAKER", p))).toEqual([]);
  });
});
