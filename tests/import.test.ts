import { beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { scopedDb } from "@/lib/db";
import { utcDate } from "@/lib/dates";
import { readDate, readField, readMoney, suggestMapping, validateRows, IMPORT_KINDS, templateCsv } from "@/lib/import/fields";
import { parseImportFile } from "@/lib/import/parse";
import { commitImport, loadLookups } from "@/lib/import/service";
import { leaseBalance } from "@/lib/services/leases";
import { exportTable, sectionToCsv } from "@/lib/export/tables";
import { makeOrg, resetDb } from "./helpers";

const today = utcDate(2026, 3, 15);
const csv = (s: string) => Buffer.from(s.trim().replace(/^ +/gm, ""));

describe("import value readers", () => {
  it("reads dates in common formats", () => {
    const iso = (v: Parameters<typeof readDate>[0], mf = false) => readDate(v, mf).value?.toISOString().slice(0, 10);
    expect(iso("2025-02-03")).toBe("2025-02-03");
    expect(iso("03/02/2025")).toBe("2025-02-03");
    expect(iso("02/03/2025", true)).toBe("2025-02-03");
    expect(iso("3 Feb 2025")).toBe("2025-02-03");
    expect(iso("Feb 3, 2025")).toBe("2025-02-03");
    expect(iso(45691)).toBe("2025-02-03"); // Excel serial
    expect(iso(new Date(Date.UTC(2025, 1, 3)))).toBe("2025-02-03");
    expect(readDate("31/02/2025").error).toMatch(/not a real date/);
    expect(readDate("soon").error).toBeTruthy();
  });
  it("reads money, enums and phones", () => {
    expect(readMoney("GHS 1,500.50").value).toBe(150050);
    expect(readMoney(1500).value).toBe(150000);
    expect(readMoney("abc").error).toBeTruthy();
    const freq = IMPORT_KINDS.leases.fields.find((f) => f.key === "frequency")!;
    expect(readField(freq, "monthly").value).toBe("MONTHLY");
    expect(readField(freq, "Yearly").value).toBe("ANNUAL");
    expect(readField(freq, "fortnightly").error).toMatch(/not one of/);
    const method = IMPORT_KINDS.payments.fields.find((f) => f.key === "method")!;
    expect(readField(method, "MoMo").value).toBe("MOBILE_MONEY");
    const phone = IMPORT_KINDS.tenants.fields.find((f) => f.key === "phone")!;
    expect(readField(phone, 244123456).value).toBe("0244123456"); // Excel dropped the zero
  });
  it("suggests column mapping from headers", () => {
    expect(suggestMapping("tenants", ["Name", "Mobile", "E-mail", "Ghana Card"])).toEqual({ fullName: "Name", phone: "Mobile", email: "E-mail", idNumber: "Ghana Card" });
    // the template's own headers map back exactly
    const headers = templateCsv("leases").split("\r\n")[0].replace(/^﻿/, "").split(",");
    const m = suggestMapping("leases", headers);
    expect(Object.keys(m)).toHaveLength(IMPORT_KINDS.leases.fields.length);
  });
});

describe("import end to end", () => {
  let orgId: string;
  let ownerId: string;
  let db: ReturnType<typeof scopedDb>;
  beforeAll(async () => {
    await resetDb();
    const { org, owner } = await makeOrg("Import");
    orgId = org.id;
    ownerId = owner.id;
    db = scopedDb(org.id);
  });

  async function run(kind: keyof typeof IMPORT_KINDS, buf: Buffer, name = "f.csv") {
    const p = await parseImportFile(name, buf);
    const results = validateRows(kind, p.rows, p.headers, suggestMapping(kind, p.headers), await loadLookups(db), { firstRow: p.firstRow });
    const r = await commitImport(db, orgId, kind, results, today, ownerId);
    return { results, r };
  }

  it("imports properties, units, tenants, leases and payments, skipping duplicates and reporting errors", async () => {
    let x = await run("properties", csv(`Property name,Address,Property type
      Palm Court,1 Palm St,Apartment block
      Palm Court,dup in file,
      ,No name,House`));
    expect(x.results.map((r) => r.status)).toEqual(["ok", "skip", "error"]);
    expect(x.results[2]).toMatchObject({ row: 4, messages: ["Property name is missing"] });
    expect(x.r.created).toBe(1);

    // Excel file for units
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Units");
    ws.addRows([["Property", "Unit", "Rent"], ["Palm Court", "A1", 1500], ["Palm Court", "A2", "1,200"], ["Missing Court", "B1", 900]]);
    x = await run("units", Buffer.from(await wb.xlsx.writeBuffer()), "units.xlsx");
    expect(x.results.map((r) => r.status)).toEqual(["ok", "ok", "error"]);
    expect(x.results[2].messages[0]).toMatch(/Missing Court.*not found/);
    expect((await db.unit.findMany({ orderBy: { unitNumber: "asc" } })).map((u) => u.rentAmount)).toEqual([150000, 120000]);

    x = await run("tenants", csv(`Name,Phone,Email
      Ama Mensah,0244 123 456,ama@example.com
      Kofi Asante,+233 20 111 2222,not-an-email`));
    expect(x.results[1].messages[0]).toMatch(/not an email/);
    x = await run("tenants", csv(`Name,Phone
      Ama M.,244123456`));
    expect(x.results[0].status).toBe("skip"); // same phone

    x = await run("leases", csv(`Property,Unit,Tenant,Start date,End date,Rent
      Palm Court,A1,Ama Mensah,01/01/2026,31/12/2026,"1,500"
      Palm Court,A1,Nobody,01/01/2026,,1500`));
    expect(x.results.map((r) => r.status)).toEqual(["ok", "error"]);
    expect(x.r.created).toBe(1);

    x = await run("payments", csv(`Property,Unit,Tenant,Date,Amount,Method,Reference
      Palm Court,A1,Ama Mensah,2026-01-03,1500,MoMo,R1
      Palm Court,A1,Ama Mensah,2026-02-03,1500,Cash,R2`));
    expect(x.r.failed).toEqual([]);
    expect(x.r.created).toBe(2);
    // importing the same payments again does nothing
    x = await run("payments", csv(`Property,Unit,Tenant,Date,Amount,Method,Reference
      Palm Court,A1,Ama Mensah,2026-01-03,1500,MoMo,R1`));
    expect(x.r).toMatchObject({ created: 0, skipped: 1 });

    const lease = await db.lease.findFirstOrThrow();
    const bal = await leaseBalance(db, lease.id, today);
    expect(bal.overdueAmount).toBe(150000 * 2 - 0); // Jan+Feb paid; Mar, Apr due (Apr 1 < Apr 15)
  });

  it("exported lists can be imported again (same columns)", async () => {
    const section = await exportTable(db, "tenants");
    const csvText = sectionToCsv(section);
    const p = await parseImportFile("t.csv", Buffer.from(csvText));
    const m = suggestMapping("tenants", p.headers);
    expect(m.fullName).toBe("Full name");
    expect(m.phone).toBe("Phone");
    const res = validateRows("tenants", p.rows, p.headers, m, await loadLookups(db));
    expect(res.every((r) => r.status === "skip")).toBe(true);
  });
});
