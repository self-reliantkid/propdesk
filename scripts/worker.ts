// Background worker: runs the daily jobs (rent charges, lease statuses, preventive maintenance,
// reminders) and scheduled backups. Start with `npm run worker`. `npm run worker -- --once` runs
// the daily jobs once and exits (useful with an external scheduler such as system cron).
import cron from "node-cron";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { todayIn } from "@/lib/dates";
import { runDailyJobs, runDailyJobsForAll } from "@/lib/jobs/daily";
import { scheduledBackupHook } from "@/lib/jobs/backup-hook";

function log(...a: unknown[]) {
  console.log(new Date().toISOString(), "[worker]", ...a);
}

async function daily() {
  log("daily jobs starting");
  for (const r of await runDailyJobsForAll()) {
    log(`org ${r.orgId}: charges+${r.chargesCreated}, lease changes ${r.leaseStatusChanges}, units freed ${r.unitsFreed}, preventive+${r.preventiveCreated}, reminders ${JSON.stringify(r.reminders)}${r.errors.length ? `, ERRORS ${r.errors.join("; ")}` : ""}`);
  }
}

/** On start-up, catch up any organisation whose daily run has not happened yet today. */
async function catchUp() {
  const orgs = await prisma.organization.findMany({ where: { active: true }, select: { id: true, timezone: true, lastDailyRunAt: true, slug: true } });
  for (const o of orgs) {
    const today = todayIn(o.timezone);
    const last = o.lastDailyRunAt ? todayIn(o.timezone, o.lastDailyRunAt) : null;
    if (!last || last < today) {
      log(`catch-up run for ${o.slug}`);
      await runDailyJobs(o.id).catch((e) => log("catch-up failed", o.slug, e));
    }
  }
}

async function main() {
  if (process.argv.includes("--once")) {
    await daily();
    await prisma.$disconnect();
    return;
  }
  let running = false;
  const guard = (name: string, fn: () => Promise<void>) => async () => {
    if (running) return log(`${name} skipped: previous run still busy`);
    running = true;
    try {
      await fn();
    } catch (e) {
      log(`${name} failed`, e);
    } finally {
      running = false;
    }
  };
  if (!cron.validate(env.reminderCron)) throw new Error(`REMINDER_CRON is not a valid cron expression: ${env.reminderCron}`);
  cron.schedule(env.reminderCron, guard("daily", daily), { timezone: env.jobsTimezone });
  log(`daily jobs scheduled "${env.reminderCron}" (${env.jobsTimezone})`);
  await scheduledBackupHook(cron, guard, log);
  await guard("catch-up", catchUp)();
  log("worker ready");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
