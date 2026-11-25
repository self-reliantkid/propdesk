// Restores a backup. THIS REPLACES ALL DATA AND UPLOADED FILES.
//
// Usage:
//   npm run restore -- ./backups/propertydesk-backup-20260101-020000-abc123.zip
//   npm run restore -- --from-s3 propertydesk-backup-20260101-020000-abc123.zip
//   npm run restore -- --list                   (show available backups)
// Options:
//   --yes                  do not ask for confirmation
//   --no-safety-backup     do not make a backup of the current data first
//
// Stop the app and the worker before restoring, then start them again afterwards.
import { readFile } from "node:fs/promises";
import readline from "node:readline/promises";
import { prisma } from "@/lib/db";
import { createBackup, downloadFromS3, listLocalBackups, readBackup, restoreBackup, s3Configured } from "@/lib/backup";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);

async function main() {
  if (flag("--list") || !args.filter((a) => !a.startsWith("--")).length) {
    const local = await listLocalBackups();
    console.log(local.length ? "Local backups (newest first):" : "No local backups found.");
    for (const b of local) console.log(`  ${b.name}  ${(b.size / 1024).toFixed(0)} KB`);
    if (!flag("--list")) console.log("\nUsage: npm run restore -- <backup file> [--yes] [--no-safety-backup]   (or --from-s3 <name>)");
    return;
  }
  const target = args.filter((a) => !a.startsWith("--"))[0];
  let buf: Buffer;
  if (flag("--from-s3")) {
    if (!s3Configured()) throw new Error("S3 is not configured (BACKUP_S3_* settings).");
    console.log(`Downloading ${target} from S3…`);
    buf = await downloadFromS3(target);
  } else buf = await readFile(target);

  const { manifest } = readBackup(buf);
  const total = Object.values(manifest.counts).reduce((s, n) => s + n, 0);
  console.log(`Backup made ${manifest.createdAt}: ${manifest.counts.Organization ?? 0} organisation(s), ${total} records.`);
  console.log("Restoring will REPLACE ALL CURRENT DATA AND FILES with this backup.");
  if (!flag("--yes")) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Type RESTORE to continue: ');
    rl.close();
    if (answer.trim() !== "RESTORE") {
      console.log("Cancelled. Nothing was changed.");
      return;
    }
  }
  if (!flag("--no-safety-backup")) {
    const s = await createBackup("PRE_RESTORE");
    console.log(`Safety backup of the current data: ${s.fileName}`);
  }
  const r = await restoreBackup(buf);
  console.log(`Restore complete: ${Object.entries(r.counts).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(", ")}; ${r.files} file(s).`);
  console.log("All users must sign in again if their sessions were created after this backup.");
}

main()
  .catch((e) => {
    console.error("Restore FAILED:", e instanceof Error ? e.message : e);
    console.error("If the error happened while writing data, the database was left unchanged.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
