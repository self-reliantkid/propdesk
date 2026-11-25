// Import workflow on the server: stash the parsed file, validate with live lookups, then create
// records. Parsed files are kept for 24 hours in UPLOAD_DIR/_imports/<org>/<id>.json.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ScopedDb } from "../db";
import { uploadRoot } from "../storage";
import { createLeaseRecord, LeaseConflictError } from "../services/leases";
import { recordPayment } from "../services/payments";
import { IMPORT_KINDS, nameKey, phoneKey, validateRows, type ImportKind, type Lookups, type RowResult } from "./fields";
import type { Parsed } from "./parse";

const dir = (orgId: string) => {
  if (!/^[a-z0-9]+$/i.test(orgId)) throw new Error("Invalid organisation");
  return path.join(uploadRoot(), "_imports", orgId);
};
const fileFor = (orgId: string, id: string) => {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid import id");
  return path.join(dir(orgId), `${id}.json`);
};

export async function stashImport(orgId: string, fileName: string, parsed: Parsed) {
  await mkdir(dir(orgId), { recursive: true });
  // clean up old stashes
  for (const f of await readdir(dir(orgId)).catch(() => [] as string[])) {
    const p = path.join(dir(orgId), f);
    const s = await stat(p).catch(() => null);
    if (s && Date.now() - s.mtimeMs > 86_400_000) await rm(p, { force: true });
  }
  const id = randomUUID();
  await writeFile(fileFor(orgId, id), JSON.stringify({ fileName, ...parsed }));
  return id;
}

export async function loadImport(orgId: string, id: string): Promise<Parsed & { fileName: string }> {
  const raw = JSON.parse(await readFile(fileFor(orgId, id), "utf8"));
  // revive dates
  raw.rows = raw.rows.map((r: unknown[]) => r.map((c) => (typeof c === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(c) ? new Date(c) : c)));
  return raw;
}

export async function dropImport(orgId: string, id: string) {
  await rm(fileFor(orgId, id), { force: true });
}

export async function loadLookups(db: ScopedDb): Promise<Lookups> {
  const [props, units, tenants, receipts] = await Promise.all([
    db.property.findMany({ select: { id: true, name: true } }),
    db.unit.findMany({ select: { id: true, propertyId: true, unitNumber: true } }),
    db.tenant.findMany({ select: { id: true, fullName: true, phone: true, altPhone: true } }),
    db.payment.findMany({ select: { receiptNo: true } }),
  ]);
  const byName = new Map<string, string[]>();
  for (const t of tenants) byName.set(nameKey(t.fullName), [...(byName.get(nameKey(t.fullName)) ?? []), t.id]);
  const byPhone = new Map<string, string>();
  for (const t of tenants) for (const p of [t.phone, t.altPhone]) if (p && !byPhone.has(phoneKey(p))) byPhone.set(phoneKey(p), t.id);
  return {
    properties: new Map(props.map((p) => [nameKey(p.name), p.id])),
    units: new Map(units.map((u) => [`${u.propertyId}|${u.unitNumber.toLowerCase().replace(/\s+/g, "")}`, u.id])),
    tenantsByPhone: byPhone,
    tenantsByName: byName,
    receiptNos: new Set(receipts.map((r) => r.receiptNo.toLowerCase())),
  };
}

export async function validateImport(db: ScopedDb, orgId: string, id: string, kind: ImportKind, mapping: Record<string, string>, monthFirst: boolean) {
  const parsed = await loadImport(orgId, id);
  const results = validateRows(kind, parsed.rows, parsed.headers, mapping, await loadLookups(db), { monthFirst, firstRow: parsed.firstRow });
  return { parsed, results };
}

export type CommitResult = { created: number; skipped: number; failed: { row: number; message: string }[] };

export async function commitImport(db: ScopedDb, orgId: string, kind: ImportKind, results: RowResult[], today: Date, userId: string): Promise<CommitResult> {
  const out: CommitResult = { created: 0, skipped: results.filter((r) => r.status === "skip").length, failed: [] };
  for (const r of results.filter((x) => x.status === "ok")) {
    const d = r.data as Record<string, never>;
    try {
      switch (kind) {
        case "properties":
          await db.property.create({
            data: {
              organizationId: orgId,
              name: d.name,
              address: d.address,
              city: d.city,
              region: d.region,
              gpsAddress: d.gpsAddress,
              type: d.type ?? "OTHER",
              plannedUnits: d.plannedUnits ?? 1,
              yearBuilt: d.yearBuilt,
              purchaseDate: d.purchaseDate,
              purchasePrice: d.purchasePrice,
              insuranceProvider: d.insuranceProvider,
              insurancePolicyNo: d.insurancePolicyNo,
              insuranceRenewalDate: d.insuranceRenewalDate,
              notes: d.notes,
            },
          });
          break;
        case "units":
          await db.unit.create({
            data: { organizationId: orgId, propertyId: d.propertyId, unitNumber: d.unitNumber, description: d.description, bedrooms: d.bedrooms, bathrooms: d.bathrooms, size: d.size, rentAmount: d.rentAmount ?? 0, notes: d.notes },
          });
          break;
        case "tenants":
          await db.tenant.create({
            data: {
              organizationId: orgId,
              fullName: d.fullName,
              phone: d.phone,
              altPhone: d.altPhone,
              email: d.email,
              idType: d.idType,
              idNumber: d.idNumber,
              occupation: d.occupation,
              employer: d.employer,
              emergencyName: d.emergencyName,
              emergencyPhone: d.emergencyPhone,
              notes: d.notes,
            },
          });
          break;
        case "leases":
          await createLeaseRecord(
            db,
            orgId,
            { unitId: d.unitId, tenantId: d.tenantId, startDate: d.startDate, endDate: d.endDate ?? null, rentAmount: d.rentAmount, frequency: d.frequency, depositAmount: d.depositAmount, advanceMonths: d.advanceMonths, notes: d.notes },
            today,
          );
          break;
        case "payments": {
          const leases = await db.lease.findMany({ where: { unitId: d.unitId, tenantId: d.tenantId }, orderBy: { startDate: "desc" } });
          const paidAt = d.paidAt as unknown as Date;
          const lease = leases.find((l) => l.startDate <= paidAt && (!l.endDate || l.endDate >= paidAt)) ?? leases.find((l) => l.startDate <= paidAt) ?? leases[leases.length - 1];
          if (!lease) throw new Error(`No lease found for ${d.tenant} in unit ${d.unit}. Import the lease first.`);
          const dup = await db.payment.findFirst({ where: { leaseId: lease.id, paidAt, amount: d.amount, ...(d.reference ? { reference: d.reference } : {}), voided: false } });
          if (dup) {
            out.skipped++;
            continue;
          }
          await recordPayment(db, orgId, { leaseId: lease.id, amount: d.amount, paidAt, method: d.method, reference: d.reference, notes: d.notes ?? "Imported", recordedById: userId, receiptNo: d.receiptNo || undefined }, today);
          break;
        }
      }
      out.created++;
    } catch (e) {
      out.failed.push({ row: r.row, message: e instanceof LeaseConflictError ? e.message : e instanceof Error ? e.message.split("\n").slice(-1)[0].slice(0, 300) : "Could not be saved" });
    }
  }
  return out;
}

export { IMPORT_KINDS };
