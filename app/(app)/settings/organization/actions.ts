"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, type ActionState } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { checkbox, int, optEmail, optPhone, optText, text } from "@/lib/validation";
import { audit } from "@/lib/audit";

const schema = z.object({
  name: text("Organisation name"),
  phone: optPhone(),
  email: optEmail(),
  address: optText(300),
  currency: z.string().trim().min(3).max(4).toUpperCase(),
  dateFormat: z.string().min(4).max(20),
  timezone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, { error: "Unknown timezone. Use a name like Africa/Accra." }),
  rentReminderDays: int("Days before rent is due", 0, 60),
  overdueReminderEvery: int("Overdue reminder interval", 1, 60),
  leaseExpiryDays: int("Days before a lease ends", 1, 365),
  insuranceReminderDays: int("Days before insurance renewal", 1, 365),
  inspectionReminderDays: int("Days before an inspection", 0, 90),
  emailStaffReminders: checkbox(),
  remindTenants: checkbox(),
  receiptPrefix: z.string().trim().min(1).max(8).regex(/^[A-Z0-9-]+$/i, { error: "Use letters, numbers or dashes only." }),
});

export async function updateOrganization(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("settings.manage");
    const data = parseForm(schema, fd);
    const before = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    const after = await prisma.organization.update({ where: { id: ctx.orgId }, data });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "SETTINGS", entityType: "Organization", entityId: ctx.orgId, summary: "Updated organisation settings", before, after });
    revalidatePath("/", "layout");
    return { ok: true, message: "Settings saved." };
  });
}
