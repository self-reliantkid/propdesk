"use server";
import { revalidatePath } from "next/cache";
import { handle, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { notify } from "@/lib/notify";
import { runDailyJobs } from "@/lib/jobs/daily";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";

export async function sendTestEmail(): Promise<ActionState> {
  return handle(new FormData(), async () => {
    const ctx = await requirePermission("settings.manage");
    rateLimit(`test-email:${ctx.orgId}`, 5, 60 * 60);
    const res = await notify({
      orgId: ctx.orgId,
      type: "SYSTEM",
      title: "Test email from PropertyDesk",
      body: "If you can read this, email notifications are working.",
      external: { email: ctx.user.email },
    });
    revalidatePath("/settings/notifications");
    const r = res[0];
    if (r?.status === "SENT") return { ok: true, message: `Test email sent to ${ctx.user.email}.` };
    return { ok: false, error: `Email ${r?.status === "SKIPPED" ? "skipped" : "failed"}: ${r?.error ?? "unknown reason"}` };
  });
}

export async function runRemindersNow(): Promise<ActionState> {
  return handle(new FormData(), async () => {
    const ctx = await requirePermission("settings.manage");
    const r = await runDailyJobs(ctx.orgId);
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "SETTINGS", entityType: "Organization", entityId: ctx.orgId, summary: "Ran daily reminders and rent charges manually" });
    revalidatePath("/", "layout");
    const sent = Object.values(r.reminders).reduce((s, v) => s + v, 0);
    if (r.errors.length) return { ok: false, error: `Finished with problems: ${r.errors.join("; ")}` };
    return { ok: true, message: `Done: ${sent} reminder${sent === 1 ? "" : "s"} sent, ${r.chargesCreated} rent charge${r.chargesCreated === 1 ? "" : "s"} added, ${r.preventiveCreated} scheduled task${r.preventiveCreated === 1 ? "" : "s"} created.` };
  });
}
