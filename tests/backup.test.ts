import { beforeAll, describe, expect, it } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { prisma, scopedDb } from "@/lib/db";
import { utcDate } from "@/lib/dates";
import { saveBuffer, readUpload } from "@/lib/storage";
import { createLeaseRecord } from "@/lib/services/leases";
import { applyRetention, createBackup, decrypt, encrypt, localBackupPath, modelOrder, restoreBackup } from "@/lib/backup";
import { makeOrg, resetDb } from "./helpers";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4830000000049454e44ae426082", "hex");

describe("backup and restore", () => {
  let orgId: string;
  let stored: string;
  let renewedId: string;
  beforeAll(async () => {
    await resetDb();
    const { org } = await makeOrg("Backup");
    orgId = org.id;
    const db = scopedDb(org.id);
    const p = await db.property.create({ data: { organizationId: org.id, name: "Palm", address: "x", type: "HOUSE", purchaseDate: utcDate(2020, 4, 1) } });
    const u = await db.unit.create({ data: { organizationId: org.id, propertyId: p.id, unitNumber: "1" } });
    const t = await db.tenant.create({ data: { organizationId: org.id, fullName: "Ama", phone: "0244000000" } });
    const l1 = await createLeaseRecord(db, org.id, { unitId: u.id, tenantId: t.id, startDate: utcDate(2025, 0, 1), endDate: utcDate(2025, 11, 31), rentAmount: 100000, frequency: "MONTHLY" }, utcDate(2026, 0, 10));
    await db.lease.update({ where: { id: l1.id }, data: { status: "RENEWED" } });
    const l2 = await createLeaseRecord(db, org.id, { unitId: u.id, tenantId: t.id, startDate: utcDate(2026, 0, 1), endDate: null, rentAmount: 110000, frequency: "MONTHLY", previousLeaseId: l1.id }, utcDate(2026, 0, 10));
    renewedId = l2.id;
    const f = await saveBuffer(org.id, PNG, "photo.png");
    stored = f.storedName;
    await db.document.create({ data: { organizationId: org.id, entityType: "PROPERTY", entityId: p.id, kind: "PHOTO", propertyId: p.id, fileName: "photo.png", storedName: f.storedName, mimeType: "image/png", size: PNG.length } });
  });

  it("orders tables so references come first", () => {
    const names = modelOrder().map((m) => m.name);
    expect(names.indexOf("Organization")).toBeLessThan(names.indexOf("Property"));
    expect(names.indexOf("Property")).toBeLessThan(names.indexOf("Unit"));
    expect(names.indexOf("Unit")).toBeLessThan(names.indexOf("Lease"));
    expect(names.indexOf("Lease")).toBeLessThan(names.indexOf("Payment"));
    expect(names).not.toContain("LoginAttempt");
  });

  it("encrypts and decrypts", () => {
    const enc = encrypt(Buffer.from("hello"), "k1");
    expect(decrypt(enc, "k1").toString()).toBe("hello");
    expect(() => decrypt(enc, "wrong")).toThrow(/decrypt/);
  });

  it("restores exactly what was backed up, including files and links between leases", async () => {
    const before = {
      properties: await prisma.property.findMany({ orderBy: { id: "asc" } }),
      charges: await prisma.charge.count(),
      users: await prisma.user.findMany({ select: { id: true, passwordHash: true } }),
    };
    const b = await createBackup("MANUAL");
    expect(b.locations).toEqual(["local"]);
    const buf = await readFile(localBackupPath(b.fileName));

    // damage everything
    await prisma.organization.deleteMany({});
    await prisma.organization.create({ data: { name: "Intruder", slug: "intruder" } });
    expect(await prisma.property.count()).toBe(0);

    const r = await restoreBackup(buf);
    expect(r.counts.Property).toBe(1);
    expect(r.files).toBeGreaterThanOrEqual(1);
    expect(await prisma.organization.findMany({ select: { slug: true } })).not.toContainEqual({ slug: "intruder" });
    expect(await prisma.property.findMany({ orderBy: { id: "asc" } })).toEqual(before.properties);
    expect(await prisma.charge.count()).toBe(before.charges);
    expect(await prisma.user.findMany({ select: { id: true, passwordHash: true } })).toEqual(before.users);
    expect((await prisma.lease.findUniqueOrThrow({ where: { id: renewedId } })).previousLeaseId).toBeTruthy();
    expect((await readUpload(orgId, stored)).equals(PNG)).toBe(true);
    expect((await prisma.backupRecord.findFirst({ where: { fileName: b.fileName } }))?.status).toBe("SUCCESS");
  });

  it("rejects files that are not backups and keeps only the newest backups", async () => {
    await expect(restoreBackup(Buffer.from("nope"))).rejects.toThrow(/not a valid backup/);
    process.env.BACKUP_RETENTION_COUNT = "2";
    try {
      for (let i = 0; i < 3; i++) await createBackup("MANUAL");
      await applyRetention();
      const files = (await readdir(path.resolve("./tests/.tmp/backups"))).filter((f) => f.startsWith("propertydesk-backup-"));
      expect(files.length).toBe(2);
    } finally {
      delete process.env.BACKUP_RETENTION_COUNT;
    }
  });
});
