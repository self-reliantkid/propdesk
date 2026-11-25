// Makes a backup now. Usage: npm run backup
import { prisma } from "@/lib/db";
import { createBackup } from "@/lib/backup";

createBackup("MANUAL")
  .then((r) => {
    console.log(`Backup written: ${r.fileName} (${(r.sizeBytes / 1024).toFixed(0)} KB) to ${r.locations.join(" + ")}${r.deleted ? `; ${r.deleted} old backup(s) removed` : ""}`);
    return prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error("Backup FAILED:", e instanceof Error ? e.message : e);
    await prisma.$disconnect();
    process.exit(1);
  });
