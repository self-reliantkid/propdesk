"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { assertPropertyAccess, requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { id, optDate, optId, optText, text } from "@/lib/validation";
import { CONDITION_RATINGS } from "@/lib/constants";
import { parseMoney } from "@/lib/money";
import { todayIn } from "@/lib/dates";
import { overallCondition, prioritisedRepairs } from "@/lib/domain/maintenance";
import { createJob } from "@/lib/services/maintenance";

const newSchema = z.object({
  propertyId: id("Property"),
  unitId: optId(),
  templateId: optId(),
  title: text("Title", 150),
  scheduledFor: optDate("Inspection date"),
  inspectorName: optText(120),
});

export async function createInspection(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("inspection.perform");
    const data = parseForm(newSchema, fd);
    assertPropertyAccess(ctx, data.propertyId);
    if (!(await ctx.db.property.findUnique({ where: { id: data.propertyId } }))) throw new UserError("Please choose a property.", "propertyId");
    if (data.unitId && !(await ctx.db.unit.findFirst({ where: { id: data.unitId, propertyId: data.propertyId } }))) throw new UserError("That unit is not in this property.", "unitId");
    const tpl = data.templateId ? await ctx.db.inspectionTemplate.findUnique({ where: { id: data.templateId }, include: { items: { orderBy: { sortOrder: "asc" } } } }) : null;
    if (data.templateId && !tpl) throw new UserError("Checklist not found.", "templateId");
    const ins = await ctx.db.inspection.create({
      data: {
        organizationId: ctx.orgId,
        propertyId: data.propertyId,
        unitId: data.unitId,
        templateId: data.templateId,
        title: data.title,
        scheduledFor: data.scheduledFor ?? todayIn(ctx.org.timezone),
        inspectorId: ctx.user.id,
        inspectorName: data.inspectorName ?? ctx.user.name,
        status: "DRAFT",
      },
    });
    if (tpl?.items.length) {
      await ctx.db.inspectionItem.createMany({
        data: tpl.items.map((i, idx) => ({ organizationId: ctx.orgId, inspectionId: ins.id, section: i.section, label: i.label, categoryId: i.categoryId, sortOrder: idx })),
      });
    }
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Inspection", entityId: ins.id, summary: `Started inspection "${ins.title}"` });
    revalidatePath("/inspections");
    return { ok: true, message: "Inspection started. Go through each item.", redirectTo: `/inspections/${ins.id}` };
  });
}

/** Saves ratings for all items. If `complete` is set, marks the inspection completed. */
export async function saveInspection(inspectionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("inspection.perform");
    const ins = await ctx.db.inspection.findUnique({ where: { id: inspectionId }, include: { items: true } });
    if (!ins) throw new UserError("Inspection not found.");
    assertPropertyAccess(ctx, ins.propertyId);
    const complete = fd.get("intent") === "complete";
    const fieldErrors: Record<string, string> = {};
    for (const item of ins.items) {
      const rating = String(fd.get(`rating_${item.id}`) ?? "") || null;
      if (rating && !(rating in CONDITION_RATINGS.labels)) continue;
      const costRaw = String(fd.get(`cost_${item.id}`) ?? "").trim();
      const cost = costRaw ? parseMoney(costRaw) : null;
      if (costRaw && cost === null) fieldErrors[`cost_${item.id}`] = "Enter a number, e.g. 500";
      const notes = String(fd.get(`notes_${item.id}`) ?? "").trim().slice(0, 2000) || null;
      const repairNeeded = fd.get(`repair_${item.id}`) === "on";
      await ctx.db.inspectionItem.update({ where: { id: item.id }, data: { rating, notes, repairNeeded, estimatedCost: cost } });
    }
    if (Object.keys(fieldErrors).length) return { ok: false, error: "Some costs are not valid numbers.", fieldErrors };
    const items = await ctx.db.inspectionItem.findMany({ where: { inspectionId } });
    if (complete) {
      const unrated = items.filter((i) => !i.rating).length;
      if (unrated) throw new UserError(`${unrated} item(s) have no rating yet. Rate every item (use "Not applicable" if it doesn't apply) before completing.`);
    }
    const summary = String(fd.get("summary") ?? "").trim().slice(0, 5000) || null;
    await ctx.db.inspection.update({
      where: { id: inspectionId },
      data: {
        summary,
        overallRating: overallCondition(items.map((i) => i.rating)),
        ...(complete ? { status: "COMPLETED", inspectedAt: todayIn(ctx.org.timezone) } : {}),
      },
    });
    if (complete) await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Inspection", entityId: inspectionId, summary: `Completed inspection "${ins.title}"` });
    revalidatePath(`/inspections/${inspectionId}`);
    return { ok: true, message: complete ? "Inspection completed. Review the repair list below." : "Progress saved." };
  });
}

export async function addInspectionItem(inspectionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("inspection.perform");
    const data = parseForm(z.object({ section: text("Section", 80), label: text("Item", 200), categoryId: optId() }), fd);
    const ins = await ctx.db.inspection.findUnique({ where: { id: inspectionId }, include: { _count: { select: { items: true } } } });
    if (!ins) throw new UserError("Inspection not found.");
    assertPropertyAccess(ctx, ins.propertyId);
    await ctx.db.inspectionItem.create({ data: { ...data, organizationId: ctx.orgId, inspectionId, sortOrder: ins._count.items + 1 } });
    revalidatePath(`/inspections/${inspectionId}`);
    return { ok: true, message: "Item added." };
  });
}

export async function createRepairsFromFindings(inspectionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("maintenance.create");
    const ins = await ctx.db.inspection.findUnique({ where: { id: inspectionId }, include: { items: { include: { category: true } } } });
    if (!ins) throw new UserError("Inspection not found.");
    assertPropertyAccess(ctx, ins.propertyId);
    const chosen = new Set(fd.getAll("itemIds").map(String));
    if (!chosen.size) throw new UserError("Tick at least one finding to create a repair job.");
    const findings = prioritisedRepairs(ins.items.map((i) => ({ ...i, category: i.category?.name ?? null }))).filter((f) => chosen.has(f.id) && !f.maintenanceJobId);
    const today = todayIn(ctx.org.timezone);
    let n = 0;
    for (const f of findings) {
      const job = await createJob(
        ctx.db,
        ctx.orgId,
        {
          propertyId: ins.propertyId,
          unitId: ins.unitId,
          categoryId: f.categoryId,
          title: `${f.section}: ${f.label}`,
          description: `Found during inspection "${ins.title}". Condition: ${f.rating ?? "not rated"}.${f.notes ? `\n${f.notes}` : ""}`,
          urgency: f.urgency,
          source: "INSPECTION",
          reportedByName: ins.inspectorName,
          reportedById: ctx.user.id,
          reportedAt: today,
          estimatedCost: ctx.can("maintenance.costs") ? f.estimatedCost : null,
        },
        ctx.user.id,
      );
      await ctx.db.inspectionItem.update({ where: { id: f.id }, data: { maintenanceJobId: job.id } });
      n++;
    }
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Inspection", entityId: inspectionId, summary: `Created ${n} repair job(s) from inspection "${ins.title}"` });
    revalidatePath(`/inspections/${inspectionId}`);
    revalidatePath("/maintenance");
    return { ok: true, message: `${n} repair job(s) created.` };
  });
}

export async function deleteInspection(inspectionId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("inspection.manage");
    const ins = await ctx.db.inspection.findUnique({ where: { id: inspectionId } });
    if (!ins) throw new UserError("Inspection not found.");
    await ctx.db.inspection.delete({ where: { id: inspectionId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Inspection", entityId: inspectionId, summary: `Deleted inspection "${ins.title}"`, before: ins });
    revalidatePath("/inspections");
    return { ok: true, message: "Inspection deleted.", redirectTo: "/inspections" };
  });
}
