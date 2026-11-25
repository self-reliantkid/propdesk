// Scheduled backups for the worker. BACKUP_SCHEDULE: daily | weekly | off; BACKUP_TIME is a cron
// expression (for "weekly" the day-of-week defaults to Sunday).
import type cron from "node-cron";
import { env } from "../env";
import { createBackup, platformAdminUsers } from "../backup";
import { notify } from "../notify";

export function backupCron(): string | null {
  const schedule = env.backup.schedule;
  if (schedule === "off" || schedule === "none") return null;
  const parts = env.backup.time.trim().split(/\s+/);
  if (schedule === "weekly" && parts.length === 5 && parts[4] === "*") parts[4] = "0";
  return parts.join(" ");
}

export async function scheduledBackupHook(
  c: typeof cron,
  guard: (name: string, fn: () => Promise<void>) => () => Promise<void>,
  log: (...a: unknown[]) => void,
) {
  const expr = backupCron();
  if (!expr) return log("scheduled backups are off (BACKUP_SCHEDULE=off)");
  if (!c.validate(expr)) throw new Error(`BACKUP_TIME is not a valid cron expression: ${env.backup.time}`);
  c.schedule(
    expr,
    guard("backup", async () => {
      try {
        const r = await createBackup("SCHEDULED");
        log(`backup ok: ${r.fileName} (${r.locations.join("+")})`);
      } catch (e) {
        log("backup FAILED", e);
        for (const u of await platformAdminUsers()) {
          await notify({
            orgId: u.organizationId,
            type: "BACKUP",
            title: "Scheduled backup failed",
            body: `The backup at ${new Date().toISOString()} failed: ${e instanceof Error ? e.message : e}. Check the worker log and backup settings.`,
            link: "/settings/backups",
            userIds: [u.id],
          });
        }
      }
    }),
    { timezone: env.jobsTimezone },
  );
  log(`backups scheduled "${expr}" (${env.jobsTimezone}), keeping ${env.backup.retentionCount}`);
}
