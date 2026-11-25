// Data export. "Friendly" tables use the same column names as the import templates (so an export
// can be edited in Excel and imported again) with money in normal units. The JSON export contains
// every record of the organisation exactly as stored (money in minor units, e.g. pesewas).
import AdmZip from "adm-zip";
import { readFile } from "node:fs/promises";
import { prisma, type ScopedDb } from "../db";
import { filePath } from "../storage";
import { toMajor } from "../money";
import { EXPENSE_CATEGORIES, ID_TYPES, JOB_STATUS, LEASE_STATUS, PAYMENT_METHODS, PROPERTY_TYPES, RENT_FREQUENCIES, URGENCY, labelOf } from "../constants";
import type { Cell, Col, Section } from "../reports/data";

const d = (x: Date | null | undefined) => x ?? null;
const m = (x: number | null | undefined) => (x === null || x === undefined ? null : x);

export const EXPORT_TABLES = {
  properties: "Properties",
  units: "Units",
  tenants: "Tenants",
  leases: "Leases",
  payments: "Rent payments",
  charges: "Rent charges",
  expenses: "Expenses",
  maintenance: "Repairs",
  contractors: "Contractors",
  inspections: "Inspections",
} as const;
export type ExportTable = keyof typeof EXPORT_TABLES;

const c = (key: string, label: string, kind?: Col["kind"]): Col => ({ key, label, kind });

type LooseSection = Omit<Section, "rows"> & { rows: object[] };

export async function exportTable(db: ScopedDb, t: ExportTable): Promise<Section> {
  return (await buildTable(db, t)) as unknown as Section;
}

async function buildTable(db: ScopedDb, t: ExportTable): Promise<LooseSection> {
  switch (t) {
    case "properties": {
      const rows = await db.property.findMany({ orderBy: { name: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("name", "Property name"), c("address", "Address"), c("city", "City / town"), c("region", "Region"), c("gpsAddress", "GPS address"), c("type", "Property type"), c("plannedUnits", "Number of units", "int"), c("yearBuilt", "Year built", "int"), c("purchaseDate", "Purchase date", "date"), c("purchasePrice", "Purchase price", "money"), c("insuranceProvider", "Insurer"), c("insurancePolicyNo", "Insurance policy no."), c("insuranceRenewalDate", "Insurance renewal date", "date"), c("archived", "Archived"), c("notes", "Notes")],
        rows: rows.map((p) => ({ ...p, type: labelOf(PROPERTY_TYPES, p.type), purchasePrice: m(p.purchasePrice), archived: p.archived ? "Yes" : "" })),
      };
    }
    case "units": {
      const rows = await db.unit.findMany({ include: { property: { select: { name: true } } }, orderBy: [{ property: { name: "asc" } }, { unitNumber: "asc" }] });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("property", "Property name"), c("unitNumber", "Unit"), c("description", "Description"), c("bedrooms", "Bedrooms", "int"), c("bathrooms", "Bathrooms", "int"), c("size", "Size (sqm)"), c("rentAmount", "Monthly rent", "money"), c("status", "Status"), c("notes", "Notes")],
        rows: rows.map((u) => ({ ...u, property: u.property.name, size: u.size ?? null })),
      };
    }
    case "tenants": {
      const rows = await db.tenant.findMany({ orderBy: { fullName: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("fullName", "Full name"), c("phone", "Phone"), c("altPhone", "Other phone"), c("email", "Email"), c("idType", "ID type"), c("idNumber", "ID number"), c("occupation", "Occupation"), c("employer", "Employer"), c("emergencyName", "Emergency contact"), c("emergencyPhone", "Emergency phone"), c("notes", "Notes")],
        rows: rows.map((x) => ({ ...x, idType: x.idType ? labelOf(ID_TYPES, x.idType) : null })),
      };
    }
    case "leases": {
      const rows = await db.lease.findMany({ include: { tenant: { select: { fullName: true, phone: true } }, unit: { select: { unitNumber: true, property: { select: { name: true } } } } }, orderBy: { startDate: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("property", "Property name"), c("unit", "Unit"), c("tenant", "Tenant name"), c("tenantPhone", "Tenant phone"), c("startDate", "Start date", "date"), c("endDate", "End date", "date"), c("rentAmount", "Rent", "money"), c("frequency", "Rent paid"), c("depositAmount", "Deposit", "money"), c("advanceMonths", "Months paid in advance", "int"), c("status", "Status"), c("notes", "Notes")],
        rows: rows.map((l) => ({ ...l, property: l.unit.property.name, unit: l.unit.unitNumber, tenant: l.tenant.fullName, tenantPhone: l.tenant.phone, frequency: labelOf(RENT_FREQUENCIES, l.frequency), status: labelOf(LEASE_STATUS, l.status), endDate: d(l.endDate) })),
      };
    }
    case "payments": {
      const rows = await db.payment.findMany({ include: { tenant: { select: { fullName: true } }, lease: { select: { unit: { select: { unitNumber: true, property: { select: { name: true } } } } } } }, orderBy: { paidAt: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("property", "Property name"), c("unit", "Unit"), c("tenant", "Tenant name"), c("paidAt", "Date paid", "date"), c("amount", "Amount", "money"), c("method", "Method"), c("reference", "Reference"), c("receiptNo", "Receipt no."), c("voided", "Voided"), c("notes", "Notes")],
        rows: rows.map((p) => ({ ...p, property: p.lease.unit.property.name, unit: p.lease.unit.unitNumber, tenant: p.tenant.fullName, method: labelOf(PAYMENT_METHODS, p.method), voided: p.voided ? "Yes" : "" })),
      };
    }
    case "charges": {
      const rows = await db.charge.findMany({ include: { lease: { select: { tenant: { select: { fullName: true } }, unit: { select: { unitNumber: true, property: { select: { name: true } } } } } } }, orderBy: { dueDate: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("property", "Property name"), c("unit", "Unit"), c("tenant", "Tenant name"), c("type", "Type"), c("description", "Description"), c("periodStart", "Period start", "date"), c("periodEnd", "Period end", "date"), c("dueDate", "Due date", "date"), c("amount", "Amount", "money")],
        rows: rows.map((x) => ({ ...x, property: x.lease.unit.property.name, unit: x.lease.unit.unitNumber, tenant: x.lease.tenant.fullName })),
      };
    }
    case "expenses": {
      const rows = await db.expense.findMany({ include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } }, orderBy: { date: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("date", "Date", "date"), c("property", "Property name"), c("unit", "Unit"), c("category", "Category"), c("description", "Description"), c("vendor", "Paid to"), c("paymentMethod", "Paid by"), c("reference", "Reference"), c("amount", "Amount", "money"), c("notes", "Notes")],
        rows: rows.map((e) => ({ ...e, property: e.property.name, unit: e.unit?.unitNumber ?? null, category: labelOf(EXPENSE_CATEGORIES, e.category) })),
      };
    }
    case "maintenance": {
      const rows = await db.maintenanceJob.findMany({ include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } }, category: { select: { name: true } }, contractor: { select: { name: true } } }, orderBy: { reportedAt: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("reference", "Reference"), c("reportedAt", "Reported", "date"), c("property", "Property name"), c("unit", "Unit"), c("category", "Category"), c("title", "Title"), c("description", "Description"), c("urgency", "Urgency"), c("status", "Status"), c("contractor", "Contractor"), c("quotedCost", "Quoted cost", "money"), c("actualCost", "Final cost", "money"), c("completedAt", "Completed", "date"), c("rating", "Rating", "int")],
        rows: rows.map((j) => ({ ...j, property: j.property.name, unit: j.unit?.unitNumber ?? null, category: j.category?.name ?? null, contractor: j.contractor?.name ?? null, urgency: labelOf(URGENCY, j.urgency), status: labelOf(JOB_STATUS, j.status), rating: j.contractorRating })),
      };
    }
    case "contractors": {
      const rows = await db.contractor.findMany({ orderBy: { name: "asc" } });
      return { title: EXPORT_TABLES[t], columns: [c("name", "Name"), c("trade", "Trade"), c("phone", "Phone"), c("email", "Email"), c("notes", "Notes")], rows };
    }
    case "inspections": {
      const rows = await db.inspection.findMany({ include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } }, orderBy: { createdAt: "asc" } });
      return {
        title: EXPORT_TABLES[t],
        columns: [c("title", "Title"), c("property", "Property name"), c("unit", "Unit"), c("status", "Status"), c("scheduledFor", "Scheduled for", "date"), c("inspectedAt", "Inspected on", "date"), c("overallRating", "Overall condition"), c("inspectorName", "Inspector"), c("summary", "Summary")],
        rows: rows.map((i) => ({ ...i, property: i.property.name, unit: i.unit?.unitNumber ?? null })),
      };
    }
  }
}

/** Every record of the organisation, as stored. Password hashes and 2FA secrets are left out. */
export async function dumpOrganisation(orgId: string) {
  const where = { organizationId: orgId };
  const [organization, users, ...rest] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId } }),
    prisma.user.findMany({ where, omit: { passwordHash: true, totpSecret: true } }),
    prisma.propertyAssignment.findMany({ where }),
    prisma.property.findMany({ where }),
    prisma.utilityAccount.findMany({ where }),
    prisma.unit.findMany({ where }),
    prisma.tenant.findMany({ where }),
    prisma.lease.findMany({ where }),
    prisma.charge.findMany({ where }),
    prisma.payment.findMany({ where }),
    prisma.document.findMany({ where }),
    prisma.defectCategory.findMany({ where }),
    prisma.contractor.findMany({ where }),
    prisma.maintenanceJob.findMany({ where }),
    prisma.maintenanceUpdate.findMany({ where }),
    prisma.inspectionTemplate.findMany({ where }),
    prisma.inspectionTemplateItem.findMany({ where }),
    prisma.inspection.findMany({ where }),
    prisma.inspectionItem.findMany({ where }),
    prisma.preventiveSchedule.findMany({ where }),
    prisma.expense.findMany({ where }),
    prisma.notification.findMany({ where }),
    prisma.auditLog.findMany({ where }),
  ]);
  const names = ["propertyAssignments", "properties", "utilityAccounts", "units", "tenants", "leases", "charges", "payments", "documents", "defectCategories", "contractors", "maintenanceJobs", "maintenanceUpdates", "inspectionTemplates", "inspectionTemplateItems", "inspections", "inspectionItems", "preventiveSchedules", "expenses", "notifications", "auditLogs"];
  return {
    format: "propertydesk-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    note: "Money values are in minor units (e.g. pesewas: 150000 = 1,500.00). Dates are ISO 8601 (UTC).",
    organization,
    users,
    ...Object.fromEntries(names.map((n, i) => [n, rest[i]])),
  };
}

export function sectionToCsv(s: Section): string {
  const cell = (v: Cell, kind?: Col["kind"]) => {
    let x: string;
    if (v === null || v === undefined) x = "";
    else if (v instanceof Date) x = v.toISOString().slice(0, 10);
    else if (kind === "money" && typeof v === "number") x = toMajor(v).toFixed(2);
    else x = String(v);
    if (/^[=+\-@\t\r]/.test(x) && typeof v !== "number") x = `'${x}`;
    return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  return "﻿" + [s.columns.map((c) => cell(c.label)).join(","), ...s.rows.map((r) => s.columns.map((c) => cell(r[c.key], c.kind)).join(","))].join("\r\n") + "\r\n";
}

/** ZIP with data.json, one CSV per table and every uploaded file. */
export async function fullExportZip(db: ScopedDb, orgId: string): Promise<{ buf: Buffer; files: number; missing: number }> {
  const zip = new AdmZip();
  const dump = await dumpOrganisation(orgId);
  zip.addFile("data.json", Buffer.from(JSON.stringify(dump, null, 1)));
  for (const t of Object.keys(EXPORT_TABLES) as ExportTable[]) zip.addFile(`csv/${t}.csv`, Buffer.from(sectionToCsv(await exportTable(db, t))));
  const docs = await db.document.findMany({ select: { storedName: true, fileName: true, entityType: true, id: true } });
  let files = 0;
  let missing = 0;
  const index = ["document_id,entity_type,original_name,path_in_zip"];
  for (const doc of docs) {
    try {
      const buf = await readFile(filePath(orgId, doc.storedName));
      const inZip = `uploads/${doc.storedName}`;
      zip.addFile(inZip, buf);
      index.push([doc.id, doc.entityType, `"${doc.fileName.replace(/"/g, '""')}"`, inZip].join(","));
      files++;
    } catch {
      missing++;
    }
  }
  zip.addFile("uploads/index.csv", Buffer.from(index.join("\r\n")));
  zip.addFile(
    "README.txt",
    Buffer.from(
      `PropertyDesk data export\r\nOrganisation: ${dump.organization?.name}\r\nExported: ${dump.exportedAt}\r\n\r\n` +
        `data.json      every record, as stored (money in minor units)\r\ncsv/           readable tables (money in normal units); the properties, units,\r\n               tenants, leases and payments files can be imported again\r\nuploads/       photos and documents; index.csv lists what each file belongs to\r\n` +
        (missing ? `\r\nNote: ${missing} file(s) listed in the database were not found on disk.\r\n` : ""),
    ),
  );
  return { buf: zip.toBuffer(), files, missing };
}
