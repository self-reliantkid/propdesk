// Backups and restore.
//
// A backup is one ZIP file containing every table (all organisations, as JSON) and every uploaded
// file. It works the same on PostgreSQL and SQLite and can be restored into either. Backups are
// written to BACKUP_LOCAL_DIR and, if configured, copied to S3-compatible storage. Old backups
// beyond BACKUP_RETENTION_COUNT are deleted in both places. If BACKUP_ENCRYPTION_KEY is set the
// ZIP is encrypted with AES-256-GCM (file ends in .zip.enc) and the same key is needed to restore.
import AdmZip from "adm-zip";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile, cp } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Prisma, prisma } from "./db";
import { env } from "./env";
import { uploadRoot } from "./storage";

export const BACKUP_FORMAT = "propertydesk-backup";
const MAGIC = Buffer.from("PDBK1");
/** Deployment-level tables that are not part of a backup. */
const SKIP_MODELS = new Set(["LoginAttempt", "BackupRecord"]);

type ModelInfo = { name: string; delegate: string; dateFields: string[]; selfFks: string[]; deps: string[] };

/** All models from the Prisma schema, ordered so that every model comes after the ones it references. */
export function modelOrder(): ModelInfo[] {
  const models = Prisma.dmmf.datamodel.models.filter((m) => !SKIP_MODELS.has(m.name));
  const info: ModelInfo[] = models.map((m) => {
    const rels = m.fields.filter((f) => f.kind === "object" && (f.relationFromFields?.length ?? 0) > 0);
    return {
      name: m.name,
      delegate: m.name.charAt(0).toLowerCase() + m.name.slice(1),
      dateFields: m.fields.filter((f) => f.kind === "scalar" && f.type === "DateTime").map((f) => f.name),
      selfFks: rels.filter((f) => f.type === m.name).flatMap((f) => [...(f.relationFromFields ?? [])]),
      deps: [...new Set(rels.filter((f) => f.type !== m.name && !SKIP_MODELS.has(f.type)).map((f) => f.type))],
    };
  });
  const out: ModelInfo[] = [];
  const done = new Set<string>();
  const visit = (m: ModelInfo, stack: Set<string>) => {
    if (done.has(m.name)) return;
    if (stack.has(m.name)) throw new Error(`Circular relation involving ${m.name}`);
    stack.add(m.name);
    for (const d of m.deps) visit(info.find((x) => x.name === d)!, stack);
    stack.delete(m.name);
    done.add(m.name);
    out.push(m);
  };
  for (const m of info) visit(m, new Set());
  return out;
}

type Delegate = { findMany: (a: unknown) => Promise<Record<string, unknown>[]>; createMany: (a: unknown) => Promise<unknown>; deleteMany: (a?: unknown) => Promise<unknown>; update: (a: unknown) => Promise<unknown> };
const delegate = (client: unknown, name: string) => (client as Record<string, Delegate>)[name];

// ---------------------------------------------------------------- encryption
function keyFrom(secret: string, salt: Buffer) {
  return scryptSync(secret, salt, 32);
}
export function encrypt(buf: Buffer, secret: string): Buffer {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFrom(secret, salt), iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), enc]);
}
export function decrypt(buf: Buffer, secret: string): Buffer {
  if (!buf.subarray(0, 5).equals(MAGIC)) throw new Error("Not an encrypted PropertyDesk backup.");
  const salt = buf.subarray(5, 21);
  const iv = buf.subarray(21, 33);
  const tag = buf.subarray(33, 49);
  const d = createDecipheriv("aes-256-gcm", keyFrom(secret, salt), iv);
  d.setAuthTag(tag);
  try {
    return Buffer.concat([d.update(buf.subarray(49)), d.final()]);
  } catch {
    throw new Error("Could not decrypt the backup. Check BACKUP_ENCRYPTION_KEY.");
  }
}

// ---------------------------------------------------------------- S3
export function s3Configured() {
  return Boolean(env.backup.s3.bucket && env.backup.s3.accessKeyId && env.backup.s3.secretAccessKey);
}
function s3() {
  return new S3Client({
    region: env.backup.s3.region,
    endpoint: env.backup.s3.endpoint || undefined,
    forcePathStyle: env.backup.s3.forcePathStyle,
    credentials: { accessKeyId: env.backup.s3.accessKeyId, secretAccessKey: env.backup.s3.secretAccessKey },
  });
}
async function s3Keys(): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: env.backup.s3.bucket, Prefix: env.backup.s3.prefix, ContinuationToken: token }));
    for (const o of r.Contents ?? []) if (o.Key && /propertydesk-backup-.*\.zip(\.enc)?$/.test(o.Key)) keys.push(o.Key);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return keys.sort();
}
export async function downloadFromS3(fileName: string): Promise<Buffer> {
  const r = await s3().send(new GetObjectCommand({ Bucket: env.backup.s3.bucket, Key: env.backup.s3.prefix + fileName }));
  return Buffer.from(await r.Body!.transformToByteArray());
}

// ---------------------------------------------------------------- create
async function addDir(zip: AdmZip, dir: string, zipPath: string) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  let n = 0;
  for (const e of entries) {
    if (e.name === "_imports") continue; // temporary import files
    const full = path.join(dir, e.name);
    if (e.isDirectory()) n += await addDir(zip, full, `${zipPath}${e.name}/`);
    else if (e.isFile()) {
      zip.addFile(`${zipPath}${e.name}`, await readFile(full));
      n++;
    }
  }
  return n;
}

/** Builds the backup ZIP in memory. */
export async function buildBackupZip(): Promise<{ buf: Buffer; counts: Record<string, number>; files: number }> {
  const zip = new AdmZip();
  const counts: Record<string, number> = {};
  for (const m of modelOrder()) {
    const rows: Record<string, unknown>[] = [];
    let cursor: string | undefined;
    for (;;) {
      const batch = await delegate(prisma, m.delegate).findMany({ take: 2000, orderBy: { id: "asc" }, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
      rows.push(...batch);
      if (batch.length < 2000) break;
      cursor = batch[batch.length - 1].id as string;
    }
    counts[m.name] = rows.length;
    zip.addFile(`db/${m.name}.json`, Buffer.from(JSON.stringify(rows)));
  }
  const files = await addDir(zip, uploadRoot(), "uploads/");
  const manifest = { format: BACKUP_FORMAT, version: 1, createdAt: new Date().toISOString(), databaseProvider: env.dbProvider, counts, files, order: modelOrder().map((m) => m.name) };
  zip.addFile("manifest.json", Buffer.from(JSON.stringify(manifest, null, 2)));
  return { buf: zip.toBuffer(), counts, files };
}

export type BackupResult = { id: string; fileName: string; sizeBytes: number; locations: string[]; deleted: number };

export async function createBackup(trigger: "SCHEDULED" | "MANUAL" | "PRE_RESTORE" = "MANUAL"): Promise<BackupResult> {
  const record = await prisma.backupRecord.create({ data: { status: "RUNNING", trigger } });
  try {
    const { buf: zipBuf } = await buildBackupZip();
    const secret = process.env.BACKUP_ENCRYPTION_KEY;
    const buf = secret ? encrypt(zipBuf, secret) : zipBuf;
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
    const fileName = `propertydesk-backup-${stamp}-${record.id.slice(-6)}.zip${secret ? ".enc" : ""}`;
    const locations: string[] = [];
    const dir = path.resolve(env.backup.localDir);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, fileName), buf, { mode: 0o600 });
    locations.push("local");
    if (s3Configured()) {
      await s3().send(new PutObjectCommand({ Bucket: env.backup.s3.bucket, Key: env.backup.s3.prefix + fileName, Body: buf, ContentType: "application/octet-stream" }));
      locations.push("s3");
    }
    const deleted = await applyRetention();
    await prisma.backupRecord.update({ where: { id: record.id }, data: { status: "SUCCESS", finishedAt: new Date(), fileName, sizeBytes: buf.length, locations: locations.join(",") } });
    return { id: record.id, fileName, sizeBytes: buf.length, locations, deleted };
  } catch (e) {
    await prisma.backupRecord.update({ where: { id: record.id }, data: { status: "FAILED", finishedAt: new Date(), error: e instanceof Error ? e.message.slice(0, 1000) : String(e) } });
    throw e;
  }
}

/** Keeps the newest BACKUP_RETENTION_COUNT backups locally and in S3. Returns how many were removed. */
export async function applyRetention(): Promise<number> {
  const keep = Math.max(1, env.backup.retentionCount);
  let deleted = 0;
  const dir = path.resolve(env.backup.localDir);
  const local = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^propertydesk-backup-.*\.zip(\.enc)?$/.test(f)).sort();
  for (const f of local.slice(0, Math.max(0, local.length - keep))) {
    await rm(path.join(dir, f), { force: true });
    deleted++;
  }
  if (s3Configured()) {
    const keys = await s3Keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - keep))) {
      await s3().send(new DeleteObjectCommand({ Bucket: env.backup.s3.bucket, Key: k }));
      deleted++;
    }
  }
  return deleted;
}

export async function listLocalBackups() {
  const dir = path.resolve(env.backup.localDir);
  const names = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^propertydesk-backup-.*\.zip(\.enc)?$/.test(f)).sort().reverse();
  return Promise.all(names.map(async (n) => ({ name: n, size: (await stat(path.join(dir, n))).size })));
}

export function localBackupPath(fileName: string) {
  if (!/^propertydesk-backup-[\w-]+\.zip(\.enc)?$/.test(fileName)) throw new Error("Invalid backup name");
  return path.join(path.resolve(env.backup.localDir), fileName);
}

// ---------------------------------------------------------------- restore
export type RestoreSummary = { counts: Record<string, number>; files: number; createdAt: string };

export function readBackup(buf: Buffer): { zip: AdmZip; manifest: { format: string; version: number; createdAt: string; counts: Record<string, number> } } {
  if (buf.subarray(0, 5).equals(MAGIC)) {
    const secret = process.env.BACKUP_ENCRYPTION_KEY;
    if (!secret) throw new Error("This backup is encrypted. Set BACKUP_ENCRYPTION_KEY to the key used when it was made.");
    buf = decrypt(buf, secret);
  }
  let zip: AdmZip;
  try {
    zip = new AdmZip(buf);
  } catch {
    throw new Error("The file is not a valid backup ZIP.");
  }
  const m = zip.getEntry("manifest.json");
  if (!m) throw new Error("The ZIP has no manifest.json, so it is not a PropertyDesk backup.");
  const manifest = JSON.parse(m.getData().toString("utf8"));
  if (manifest.format !== BACKUP_FORMAT) throw new Error("The ZIP is not a PropertyDesk backup.");
  if (manifest.version > 1) throw new Error(`This backup was made by a newer version (format ${manifest.version}). Update PropertyDesk first.`);
  return { zip, manifest };
}

/**
 * Replaces ALL data (every organisation) and all uploaded files with the contents of the backup.
 * The database part runs in one transaction: if anything fails nothing is changed.
 */
export async function restoreBackup(buf: Buffer): Promise<RestoreSummary> {
  const { zip, manifest } = readBackup(buf);
  const order = modelOrder();
  const data = new Map<string, Record<string, unknown>[]>();
  for (const m of order) {
    const e = zip.getEntry(`db/${m.name}.json`);
    const rows = e ? (JSON.parse(e.getData().toString("utf8")) as Record<string, unknown>[]) : [];
    for (const r of rows) for (const f of m.dateFields) if (typeof r[f] === "string") r[f] = new Date(r[f] as string);
    data.set(m.name, rows);
  }
  const counts: Record<string, number> = {};
  await prisma.$transaction(
    async (tx) => {
      for (const m of [...order].reverse()) await delegate(tx, m.delegate).deleteMany({});
      for (const m of order) {
        const rows = data.get(m.name)!;
        counts[m.name] = rows.length;
        const prepared = m.selfFks.length ? rows.map((r) => ({ ...r, ...Object.fromEntries(m.selfFks.map((f) => [f, null])) })) : rows;
        for (let i = 0; i < prepared.length; i += 500) await delegate(tx, m.delegate).createMany({ data: prepared.slice(i, i + 500) });
        // second pass for links between rows of the same table (e.g. lease renewals)
        for (const r of rows) {
          const links = Object.fromEntries(m.selfFks.filter((f) => r[f]).map((f) => [f, r[f]]));
          if (Object.keys(links).length) await delegate(tx, m.delegate).update({ where: { id: r.id }, data: links });
        }
      }
    },
    { timeout: 10 * 60_000, maxWait: 60_000 },
  );

  // Files: extract to a fresh folder, then swap it in place of the current uploads.
  const root = uploadRoot();
  const tmp = `${root}.restore-${Date.now()}`;
  let files = 0;
  for (const e of zip.getEntries()) {
    if (e.isDirectory || !e.entryName.startsWith("uploads/")) continue;
    const rel = e.entryName.slice("uploads/".length);
    if (!rel || rel.split("/").some((p) => p === ".." || p === "") || path.isAbsolute(rel)) continue; // no path traversal
    const dest = path.join(tmp, rel);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, e.getData());
    files++;
  }
  await mkdir(tmp, { recursive: true });
  await rm(root, { recursive: true, force: true });
  await cp(tmp, root, { recursive: true });
  await rm(tmp, { recursive: true, force: true });
  return { counts, files, createdAt: manifest.createdAt };
}

// ---------------------------------------------------------------- who may manage backups
/**
 * Backups contain every client's data, so only "platform admins" may download them: owners whose
 * email is listed in PLATFORM_ADMIN_EMAILS, or the owners of a deployment that has one organisation.
 */
export async function isPlatformAdmin(user: { email: string; role: string }) {
  if (user.role !== "OWNER") return false;
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes(user.email.toLowerCase())) return true;
  if (list.length) return false;
  return (await prisma.organization.count()) === 1;
}

export async function platformAdminUsers() {
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (list.length) return prisma.user.findMany({ where: { email: { in: list }, active: true, role: "OWNER" }, select: { id: true, organizationId: true } });
  if ((await prisma.organization.count()) !== 1) return [];
  return prisma.user.findMany({ where: { role: "OWNER", active: true }, select: { id: true, organizationId: true } });
}
