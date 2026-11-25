// Import definitions: which columns each import type accepts, how values are read, and the
// row-by-row validation. Validation is pure (lookups are passed in) so it is unit-tested and the
// same code runs for the preview and for the real import.
import { parseMoney } from "../money";
import { utcDate } from "../dates";
import { ID_TYPES, PAYMENT_METHODS, PROPERTY_TYPES, RENT_FREQUENCIES } from "../constants";

export type ImportKind = "properties" | "units" | "tenants" | "leases" | "payments";
export type FieldType = "text" | "date" | "money" | "int" | "number" | "email" | "phone" | "enum";
export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: { values: readonly string[]; labels: Record<string, string> };
  aliases?: string[];
  example?: string;
  help?: string;
  max?: number;
};

const enumOf = (o: { values: readonly string[]; labels: Record<string, string> }) => ({ values: o.values, labels: o.labels });

export const IMPORT_KINDS: Record<ImportKind, { label: string; description: string; fields: FieldDef[] }> = {
  properties: {
    label: "Properties",
    description: "Buildings or plots. Import these first.",
    fields: [
      { key: "name", label: "Property name", type: "text", required: true, aliases: ["property", "building", "name"], example: "Palm Court" },
      { key: "address", label: "Address", type: "text", required: true, aliases: ["location", "street"], example: "12 Palm Street, East Legon" },
      { key: "city", label: "City / town", type: "text", aliases: ["city", "town"], example: "Accra" },
      { key: "region", label: "Region", type: "text", example: "Greater Accra" },
      { key: "gpsAddress", label: "GPS address", type: "text", aliases: ["gps", "digital address", "ghana post gps"], example: "GA-123-4567" },
      { key: "type", label: "Property type", type: "enum", options: enumOf(PROPERTY_TYPES), aliases: ["type", "kind"], example: "Apartment block" },
      { key: "plannedUnits", label: "Number of units", type: "int", aliases: ["units", "no of units", "planned units"], example: "6" },
      { key: "yearBuilt", label: "Year built", type: "int", aliases: ["built"], example: "2015" },
      { key: "purchaseDate", label: "Purchase date", type: "date", example: "2016-03-01" },
      { key: "purchasePrice", label: "Purchase price", type: "money", example: "850000" },
      { key: "insuranceProvider", label: "Insurer", type: "text", aliases: ["insurance company", "insurance provider"], example: "SIC Insurance" },
      { key: "insurancePolicyNo", label: "Insurance policy no.", type: "text", aliases: ["policy number", "policy no"] },
      { key: "insuranceRenewalDate", label: "Insurance renewal date", type: "date", aliases: ["insurance renewal", "insurance expiry"], example: "2026-12-31" },
      { key: "notes", label: "Notes", type: "text", max: 2000 },
    ],
  },
  units: {
    label: "Units",
    description: "Flats, rooms, shops or houses inside a property. The property must already exist.",
    fields: [
      { key: "property", label: "Property name", type: "text", required: true, aliases: ["property", "building"], example: "Palm Court" },
      { key: "unitNumber", label: "Unit", type: "text", required: true, aliases: ["unit", "unit number", "unit no", "flat", "room", "shop"], example: "A1" },
      { key: "description", label: "Description", type: "text", aliases: ["unit type"], example: "2-bedroom flat" },
      { key: "bedrooms", label: "Bedrooms", type: "int", aliases: ["beds"], example: "2" },
      { key: "bathrooms", label: "Bathrooms", type: "int", aliases: ["baths"], example: "1" },
      { key: "size", label: "Size (sqm)", type: "number", aliases: ["size", "area"], example: "65" },
      { key: "rentAmount", label: "Monthly rent", type: "money", aliases: ["rent", "asking rent", "rent amount"], example: "1500" },
      { key: "notes", label: "Notes", type: "text", max: 2000 },
    ],
  },
  tenants: {
    label: "Tenants",
    description: "People or companies renting from you. Matched by phone number to avoid duplicates.",
    fields: [
      { key: "fullName", label: "Full name", type: "text", required: true, aliases: ["name", "tenant", "tenant name"], example: "Ama Mensah" },
      { key: "phone", label: "Phone", type: "phone", required: true, aliases: ["phone number", "mobile", "contact", "telephone"], example: "0244123456" },
      { key: "altPhone", label: "Other phone", type: "phone", aliases: ["alternative phone", "phone 2", "second phone"] },
      { key: "email", label: "Email", type: "email", aliases: ["email address", "e-mail"], example: "ama@example.com" },
      { key: "idType", label: "ID type", type: "enum", options: enumOf(ID_TYPES), aliases: ["id type"], example: "Ghana Card" },
      { key: "idNumber", label: "ID number", type: "text", aliases: ["ghana card", "id no", "id number"], example: "GHA-123456789-0" },
      { key: "occupation", label: "Occupation", type: "text" },
      { key: "employer", label: "Employer", type: "text" },
      { key: "emergencyName", label: "Emergency contact", type: "text", aliases: ["emergency contact name", "next of kin"] },
      { key: "emergencyPhone", label: "Emergency phone", type: "phone", aliases: ["emergency contact phone", "next of kin phone"] },
      { key: "notes", label: "Notes", type: "text", max: 2000 },
    ],
  },
  leases: {
    label: "Leases",
    description: "Who rents which unit, from when, for how much. Property, unit and tenant must already exist. Rent charges are created from the start date.",
    fields: [
      { key: "property", label: "Property name", type: "text", required: true, aliases: ["property", "building"], example: "Palm Court" },
      { key: "unit", label: "Unit", type: "text", required: true, aliases: ["unit number", "unit no", "flat", "room"], example: "A1" },
      { key: "tenant", label: "Tenant name", type: "text", required: true, aliases: ["tenant", "name", "full name"], example: "Ama Mensah" },
      { key: "tenantPhone", label: "Tenant phone", type: "phone", aliases: ["phone"], help: "Helps when two tenants have the same name." },
      { key: "startDate", label: "Start date", type: "date", required: true, aliases: ["start", "from", "lease start", "move in"], example: "2025-01-01" },
      { key: "endDate", label: "End date", type: "date", aliases: ["end", "to", "lease end", "expiry"], example: "2025-12-31" },
      { key: "rentAmount", label: "Rent", type: "money", required: true, aliases: ["rent", "monthly rent", "rent amount"], example: "1500", help: "Monthly rent (weekly rent for weekly leases)." },
      { key: "frequency", label: "Rent paid", type: "enum", options: enumOf(RENT_FREQUENCIES), aliases: ["frequency", "payment frequency"], example: "Monthly" },
      { key: "depositAmount", label: "Deposit", type: "money", aliases: ["security deposit"], example: "3000" },
      { key: "advanceMonths", label: "Months paid in advance", type: "int", aliases: ["advance", "advance months"] },
      { key: "notes", label: "Notes", type: "text", max: 2000 },
    ],
  },
  payments: {
    label: "Rent payments (history)",
    description: "Past rent payments. Each is linked to the tenant's lease on that unit. Import leases first.",
    fields: [
      { key: "property", label: "Property name", type: "text", required: true, aliases: ["property", "building"], example: "Palm Court" },
      { key: "unit", label: "Unit", type: "text", required: true, aliases: ["unit number", "unit no", "flat", "room"], example: "A1" },
      { key: "tenant", label: "Tenant name", type: "text", required: true, aliases: ["tenant", "name", "paid by"], example: "Ama Mensah" },
      { key: "paidAt", label: "Date paid", type: "date", required: true, aliases: ["date", "payment date", "paid on"], example: "2025-02-03" },
      { key: "amount", label: "Amount", type: "money", required: true, aliases: ["amount paid", "paid"], example: "1500" },
      { key: "method", label: "Method", type: "enum", options: enumOf(PAYMENT_METHODS), aliases: ["payment method", "paid by method", "mode"], example: "Mobile money" },
      { key: "reference", label: "Reference", type: "text", aliases: ["ref", "transaction id", "momo ref"], example: "MP250203.1234" },
      { key: "receiptNo", label: "Receipt no.", type: "text", aliases: ["receipt", "receipt number"], help: "Leave empty to number receipts automatically." },
      { key: "notes", label: "Notes", type: "text", max: 500 },
    ],
  },
};

// ---------------------------------------------------------------- auto-mapping
const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");

/** Suggests a source column for each field from the file's headers. */
export function suggestMapping(kind: ImportKind, headers: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  for (const f of IMPORT_KINDS[kind].fields) {
    const names = [f.key, f.label, ...(f.aliases ?? [])].map(norm);
    const h = headers.find((x) => !used.has(x) && names.includes(norm(x)));
    if (h) {
      out[f.key] = h;
      used.add(h);
    }
  }
  return out;
}

// ---------------------------------------------------------------- value readers
export type Raw = string | number | boolean | Date | null | undefined;
type Read<T> = { value: T | null; error?: string };

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function validDate(y: number, m0: number, d: number): Date | null {
  if (y < 100) y += 2000;
  const dt = utcDate(y, m0, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m0 && dt.getUTCDate() === d && y >= 1900 && y <= 2200 ? dt : null;
}

/** Reads dates as yyyy-mm-dd, dd/mm/yyyy (or mm/dd/yyyy if the organisation uses that), "3 Feb 2025", Excel dates. */
export function readDate(v: Raw, monthFirst = false): Read<Date> {
  if (v === null || v === undefined || v === "") return { value: null };
  if (v instanceof Date) return isNaN(v.getTime()) ? { value: null, error: "is not a valid date" } : { value: utcDate(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()) };
  if (typeof v === "number") {
    // Excel serial date (days since 1899-12-30)
    if (v > 20000 && v < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000);
      return { value: utcDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) };
    }
    return { value: null, error: "is not a valid date" };
  }
  const s = String(v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) {
    const d = validDate(+m[1], +m[2] - 1, +m[3]);
    return d ? { value: d } : { value: null, error: `"${s}" is not a real date` };
  }
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) {
    const [a, b] = monthFirst ? [+m[2], +m[1]] : [+m[1], +m[2]];
    const d = validDate(+m[3], b - 1, a);
    return d ? { value: d } : { value: null, error: `"${s}" is not a real date (expected ${monthFirst ? "MM/DD/YYYY" : "DD/MM/YYYY"})` };
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{2,4})$/i.exec(s);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) {
    const d = validDate(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
    if (d) return { value: d };
  }
  m = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(s);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] !== undefined) {
    const d = validDate(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
    if (d) return { value: d };
  }
  return { value: null, error: `"${s}" is not a date we understand (use YYYY-MM-DD or DD/MM/YYYY)` };
}

export function readMoney(v: Raw): Read<number> {
  if (v === null || v === undefined || v === "") return { value: null };
  const r = typeof v === "number" ? parseMoney(v) : parseMoney(String(v).replace(/^(GHS|GH₵|GHC|₵)\s*/i, ""));
  if (r === null) return { value: null, error: `"${v}" is not an amount (e.g. 1500 or 1,500.50)` };
  if (r < 0) return { value: null, error: "cannot be negative" };
  return { value: r };
}

function readNumber(v: Raw, int: boolean): Read<number> {
  if (v === null || v === undefined || v === "") return { value: null };
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
  if (!Number.isFinite(n) || n < 0) return { value: null, error: `"${v}" is not a number` };
  if (int && !Number.isInteger(n)) return { value: null, error: `"${v}" must be a whole number` };
  return { value: n };
}

function readEnum(v: Raw, opts: NonNullable<FieldDef["options"]>): Read<string> {
  if (v === null || v === undefined || v === "") return { value: null };
  const s = norm(String(v));
  const synonyms: Record<string, string> = { momo: "MOBILE_MONEY", mobile: "MOBILE_MONEY", bank: "BANK_TRANSFER", transfer: "BANK_TRANSFER", apartment: "APARTMENT_BLOCK", apartments: "APARTMENT_BLOCK", flats: "APARTMENT_BLOCK", shop: "COMMERCIAL", office: "COMMERCIAL", ghanacard: "GHANA_CARD", nationalid: "GHANA_CARD", passport: "PASSPORT", month: "MONTHLY", year: "ANNUAL", yearly: "ANNUAL", annually: "ANNUAL", quarter: "QUARTERLY", quarterly: "QUARTERLY", "3months": "QUARTERLY", "6months": "SEMI_ANNUAL", semiannual: "SEMI_ANNUAL", biannual: "SEMI_ANNUAL", halfyearly: "SEMI_ANNUAL", week: "WEEKLY" };
  const hit = opts.values.find((code) => norm(code) === s || norm(opts.labels[code]) === s) ?? (synonyms[s] && opts.values.includes(synonyms[s]) ? synonyms[s] : undefined);
  if (!hit) return { value: null, error: `"${v}" is not one of: ${opts.values.map((c) => opts.labels[c]).join(", ")}` };
  return { value: hit };
}

export function readField(f: FieldDef, v: Raw, monthFirst = false): Read<string | number | Date> {
  if (typeof v === "string") v = v.trim();
  switch (f.type) {
    case "date":
      return readDate(v, monthFirst);
    case "money":
      return readMoney(v);
    case "int":
      return readNumber(v, true);
    case "number":
      return readNumber(v, false);
    case "enum":
      return readEnum(v, f.options!);
    case "email": {
      if (v === null || v === undefined || v === "") return { value: null };
      const s = String(v).trim().toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? { value: s } : { value: null, error: `"${v}" is not an email address` };
    }
    case "phone": {
      if (v === null || v === undefined || v === "") return { value: null };
      let s = String(v).replace(/[^\d+]/g, "");
      if (/^\d{9}$/.test(s)) s = `0${s}`; // Excel drops the leading zero of Ghanaian numbers
      return s.replace(/\D/g, "").length >= 9 && s.length <= 16 ? { value: s } : { value: null, error: `"${v}" is not a phone number` };
    }
    default: {
      if (v === null || v === undefined || v === "") return { value: null };
      const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
      if (s.length > (f.max ?? 200)) return { value: null, error: `is too long (max ${f.max ?? 200} characters)` };
      return { value: s };
    }
  }
}

export const phoneKey = (p: string | null | undefined) => (p ? p.replace(/\D/g, "").slice(-9) : "");
export const nameKey = (s: string | null | undefined) => (s ? s.toLowerCase().replace(/\s+/g, " ").trim() : "");

// ---------------------------------------------------------------- validation
export type Lookups = {
  properties: Map<string, string>; // nameKey -> id
  units: Map<string, string>; // propertyId|unitKey -> id
  tenantsByPhone: Map<string, string>; // phoneKey -> id
  tenantsByName: Map<string, string[]>; // nameKey -> ids
  receiptNos: Set<string>;
};

export type RowResult = { row: number; status: "ok" | "skip" | "error"; messages: string[]; data: Record<string, string | number | Date | null> };

export function validateRows(kind: ImportKind, rows: Raw[][], headers: string[], mapping: Record<string, string>, lk: Lookups, opts: { monthFirst?: boolean; firstRow?: number } = {}): RowResult[] {
  const def = IMPORT_KINDS[kind];
  const idx = Object.fromEntries(Object.entries(mapping).filter(([, h]) => h).map(([k, h]) => [k, headers.indexOf(h)]));
  const seen = new Set<string>();
  const out: RowResult[] = [];
  rows.forEach((cells, i) => {
    const r: RowResult = { row: i + (opts.firstRow ?? 2), status: "ok", messages: [], data: {} };
    if (cells.every((c) => c === null || c === undefined || String(c).trim() === "")) return;
    for (const f of def.fields) {
      const raw = idx[f.key] !== undefined && idx[f.key] >= 0 ? cells[idx[f.key]] : null;
      const { value, error } = readField(f, raw, opts.monthFirst);
      if (error) r.messages.push(`${f.label} ${error}`);
      else if (value === null && f.required) r.messages.push(`${f.label} is missing`);
      r.data[f.key] = value;
    }
    if (!r.messages.length) checkRow(kind, r, lk, seen);
    if (r.messages.length && r.status === "ok") r.status = "error";
    out.push(r);
  });
  return out;
}

const unitKey = (u: string) => u.toLowerCase().replace(/\s+/g, "");

function resolveTenant(r: RowResult, lk: Lookups, name: string, phone?: string | null): string | null {
  if (phone) {
    const id = lk.tenantsByPhone.get(phoneKey(phone));
    if (id) return id;
  }
  const ids = lk.tenantsByName.get(nameKey(name)) ?? [];
  if (ids.length === 1) return ids[0];
  r.messages.push(ids.length ? `Two or more tenants are called "${name}". Add the tenant's phone number to tell them apart.` : `Tenant "${name}" was not found. Import tenants first.`);
  return null;
}

function checkRow(kind: ImportKind, r: RowResult, lk: Lookups, seen: Set<string>) {
  const d = r.data;
  const skip = (msg: string) => {
    r.status = "skip";
    r.messages.push(msg);
  };
  switch (kind) {
    case "properties": {
      const k = nameKey(d.name as string);
      if (lk.properties.has(k) || seen.has(k)) return skip("Already exists, will be skipped.");
      seen.add(k);
      return;
    }
    case "units": {
      const pid = lk.properties.get(nameKey(d.property as string));
      if (!pid) return void r.messages.push(`Property "${d.property}" was not found. Import properties first.`);
      d.propertyId = pid;
      const k = `${pid}|${unitKey(d.unitNumber as string)}`;
      if (lk.units.has(k) || seen.has(k)) return skip("Unit already exists, will be skipped.");
      seen.add(k);
      return;
    }
    case "tenants": {
      const k = phoneKey(d.phone as string);
      if (lk.tenantsByPhone.has(k) || seen.has(k)) return skip("A tenant with this phone number already exists, will be skipped.");
      seen.add(k);
      return;
    }
    case "leases":
    case "payments": {
      const pid = lk.properties.get(nameKey(d.property as string));
      if (!pid) return void r.messages.push(`Property "${d.property}" was not found.`);
      const uid = lk.units.get(`${pid}|${unitKey(d.unit as string)}`);
      if (!uid) return void r.messages.push(`Unit "${d.unit}" was not found in ${d.property}.`);
      d.unitId = uid;
      const tid = resolveTenant(r, lk, d.tenant as string, (d.tenantPhone as string) ?? null);
      if (!tid) return;
      d.tenantId = tid;
      if (kind === "leases") {
        if (d.endDate && (d.endDate as Date) < (d.startDate as Date)) r.messages.push("End date is before the start date.");
        if (!d.frequency) d.frequency = "MONTHLY";
        if ((d.rentAmount as number) <= 0) r.messages.push("Rent must be more than zero.");
        const k = `${uid}|${(d.startDate as Date).getTime()}`;
        if (seen.has(k)) r.messages.push("The same unit and start date appear twice in the file.");
        seen.add(k);
      } else {
        if (!d.method) d.method = "CASH";
        if ((d.amount as number) <= 0) r.messages.push("Amount must be more than zero.");
        if (d.receiptNo) {
          const rk = String(d.receiptNo).toLowerCase();
          if (lk.receiptNos.has(rk) || seen.has(`r:${rk}`)) r.messages.push(`Receipt number ${d.receiptNo} is already used.`);
          seen.add(`r:${rk}`);
        }
      }
      return;
    }
  }
}

/** CSV template with headers and one example row. */
export function templateCsv(kind: ImportKind) {
  const f = IMPORT_KINDS[kind].fields;
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return "﻿" + [f.map((x) => q(x.label + (x.required ? " *" : ""))).join(","), f.map((x) => q(x.example ?? "")).join(",")].join("\r\n") + "\r\n";
}
