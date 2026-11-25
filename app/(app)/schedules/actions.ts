"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { assertPropertyAccess, requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { checkbox, date, id, int, oneOf, optId, optText, text } from "@/lib/validation";
import { SCHEDULE_KINDS } from "@/lib/constants";
import { todayIn } from "@/lib/dates";
import { generatePreventiveTasks } from "@/lib/services/preventive";

const schema = z.object({
  propertyId: id("Property"),
  title: text("Title", 150),
  description: optText(1000),
  kind: oneOf(SCHEDULE_KINDS.values, "Type"),
  categoryId: optId(),
  templateId: optId(),
  intervalMonths: int("Repeat every (months)", 1, 120),
  nextDueDate: date("Next due date"),
  leadDays: int("Create it this many days before", 0, 180),
  assignedUserId: optId(),
  active: checkbox(),
});

export async function saveSchedule(scheduleId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("schedule.manage");
    const data = parseForm(schema, fd);
    assertPropertyAccess(ctx, data.propertyId);
    if (!(await ctx.db.property.findUnique({ where: { id: data.propertyId } }))) throw new UserError("Please choose a property.", "propertyId");
    if (data.kind === "INSPECTION" && !data.templateId) throw new UserError("Choose which checklist to use for the inspection.", "templateId");
    if (scheduleId) {
      const before = await ctx.db.preventiveSchedule.findUnique({ where: { id: scheduleId } });
      if (!before) throw new UserError("Schedule not found.");
      const after = await ctx.db.preventiveSchedule.update({ where: { id: scheduleId }, data });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "PreventiveSchedule", entityId: scheduleId, summary: `Updated preventive schedule "${after.title}"`, before, after });
    } else {
      const s = await ctx.db.preventiveSchedule.create({ data: { ...data, organizationId: ctx.orgId } });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "PreventiveSchedule", entityId: s.id, summary: `Created preventive schedule "${s.title}"` });
    }
    revalidatePath("/schedules");
    return { ok: true, message: "Schedule saved." };
  });
}

export async function deleteSchedule(scheduleId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("schedule.manage");
    const s = await ctx.db.preventiveSchedule.findUnique({ where: { id: scheduleId } });
    if (!s) throw new UserError("Schedule not found.");
    await ctx.db.preventiveSchedule.delete({ where: { id: scheduleId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "PreventiveSchedule", entityId: scheduleId, summary: `Deleted preventive schedule "${s.title}"`, before: s });
    revalidatePath("/schedules");
    return { ok: true, message: "Schedule deleted." };
  });
}

export async function runSchedulesNow(): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("schedule.manage");
    const made = await generatePreventiveTasks(ctx.db, ctx.orgId, todayIn(ctx.org.timezone));
    if (made.length) await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "PreventiveSchedule", summary: `Generated ${made.length} preventive task(s)` });
    revalidatePath("/schedules");
    return { ok: true, message: made.length ? `${made.length} task(s) created.` : "Nothing is due yet." };
  });
}
