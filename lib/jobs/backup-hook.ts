// Scheduled backups are wired in by the backups module.
import type cron from "node-cron";
export async function scheduledBackupHook(
  _cron: typeof cron,
  _guard: (name: string, fn: () => Promise<void>) => () => Promise<void>,
  _log: (...a: unknown[]) => void,
) {}
