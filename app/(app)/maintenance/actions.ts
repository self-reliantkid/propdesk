"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { assertPropertyAccess, requirePermission, type Ctx } from "@/lib/session";
import { audit } from "@/lib/audit";
import { date, id, oneOf, optDate, optId, optInt, optMoney, optText, text } from "@/lib/validation";
import { JOB_STATUS, URGENCY, labelOf } from "@/lib/constants";
import { todayIn } from "@/lib/dates";
import { canMoveTo } from "@/lib/domain/maintenance";
import { createJob, syncJobExpense } from "@/lib/services/maintenance";
import { notifyJobChanged } from "@/lib/notify/events";

const jobSchema = z.object({
  propertyId: id("Property"),
  unitId: optId(),
  categoryId: optId(),
  title: text("Short title", 150),
  description: text("Description", 5000),
  defectType: optText(120),
  location: optText(150),
  urgency: oneOf(URGENCY.values, "Urgency"),
  reportedByName: optText(120),
  reportedAt: date("Date reported"),
  contractorId: optId(),
  assignedUserId: optId(),
  estimatedCost: optMoney("Estimated cost"),
  quotedCost: optMoney("Quoted cost"),
  dueDate: optDate("Target date"),
});

async function validateRefs(ctx: Ctx, d: { propertyId: string; unitId: string | null; categoryId: string | null; contractorId: string | null; assignedUserId: string | null }) {
  assertPropertyAccess(ctx, d.propertyId);
  if (!(await ctx.db.property.findUnique({ where: { id: d.propertyId } }))) throw new UserError("Please choose a property.", "propertyId");
  if (d.unitId && !(await ctx.db.unit.findFirst({ where: { id: d.unitId, propertyId: d.propertyId } }))) throw new UserError("That unit is not in the chosen property.", "unitId");
  if (d.categoryId && !(await ctx.db.defectCategory.findUnique({ where: { id: d.categoryId } }))) throw new UserError("Unknown category.", "categoryId");
  if (d.contractorId && !(await ctx.db.contractor.findUnique({ where: { id: d.contractorId } }))) throw new UserError("Unknown contractor.", "contractorId");
  if (d.assignedUserId && !(await ctx.db.user.findFirst({ where: { id: d.assignedUserId, role: { in: ["OWNER", "MANAGER", "CARETAKER"] }, active: true } })))
    throw new UserError("Unknown staff member.", "assignedUserId");
}

export async function createJobAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("maintenance.create");
    const data = parseForm(jobSchema, fd);
    await validateRefs(ctx, data);
    const costs = ctx.can("maintenance.costs") ? { estimatedCost: data.estimatedCost, quotedCost: data.quotedCost } : { estimatedCost: null, quotedCost: null };
    const job = await createJob(
      ctx.db,
      ctx.orgId,
      { ...data, ...costs, reportedByName: data.reportedByName ?? ctx.user.name, reportedById: ctx.user.id, source: "STAFF" },
      ctx.user.id,
    );
    if (costs.quotedCost) await ctx.db.maintenanceJob.update({ where: { id: job.id }, data: { quotedCost: costs.quotedCost } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "MaintenanceJob", entityId: job.id, summary: `Logged repair ${job.reference}: ${job.title}` });
    await notifyJobChanged(ctx.orgId, job.id, `New ${labelOf(URGENCY, job.urgency).toLowerCase()} repair logged: ${job.title}`, ctx.user.id);
    revalidatePath("/maintenance");
    return { ok: true, message: `Repair ${job.reference} logged.`, redirectTo: `/maintenance/${job.id}` };
  });
}

export async function updateJobAction(jobId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("maintenance.update");
    const before = await ctx.db.maintenanceJob.findUnique({ where: { id: jobId } });
    if (!before) throw new UserError("Repair not found.");
    assertPropertyAccess(ctx, before.propertyId);
    const data = parseForm(jobSchema, fd);
    await validateRefs(ctx, data);
    const update = {
      ...data,
      ...(ctx.can("maintenance.costs") ? {} : { estimatedCost: before.estimatedCost, quotedCost: before.quotedCost }),
    };
    const after = await ctx.db.maintenanceJob.update({ where: { id: jobId }, data: update });
    await syncJobExpense(ctx.db, ctx.orgId, jobId);
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "MaintenanceJob", entityId: jobId, summary: `Updated repair ${after.reference}`, before, after });
    revalidatePath(`/maintenance/${jobId}`);
    return { ok: true, message: "Repair updated.", redirectTo: `/maintenance/${jobId}` };
  });
}

const statusSchema = z.object({
  toStatus: oneOf(JOB_STATUS.values, "New status"),
  note: optText(2000),
  actualCost: optMoney("Final cost"),
  quotedCost: optMoney("Quoted amount"),
  contractorRating: optInt("Rating", 1, 5),
  ratingNotes: optText(1000),
});

export async function changeJobStatus(jobId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("maintenance.update");
    const job = await ctx.db.maintenanceJob.findUnique({ where: { id: jobId } });
    if (!job) throw new UserError("Repair not found.");
    assertPropertyAccess(ctx, job.propertyId);
    const data = parseForm(statusSchema, fd);
    const costs = ctx.can("maintenance.costs");
    if (data.toStatus !== job.status && !canMoveTo(job.status, data.toStatus))
      throw new UserError(`A repair that is "${labelOf(JOB_STATUS, job.status)}" can't move to "${labelOf(JOB_STATUS, data.toStatus)}".`, "toStatus");
    if (data.toStatus === "APPROVED" && !costs) throw new UserError("Only the owner or a manager can approve a quotation.", "toStatus");
    if (data.toStatus === "QUOTED" && costs && !data.quotedCost && !job.quotedCost) throw new UserError("Please enter the quoted amount.", "quotedCost");
    const today = todayIn(ctx.org.timezone);
    const update: Record<string, unknown> = { status: data.toStatus };
    if (data.toStatus === "APPROVED") update.approvedAt = new Date();
    if (data.toStatus === "IN_PROGRESS" && !job.startedAt) update.startedAt = new Date();
    if (data.toStatus === "COMPLETED") update.completedAt = today;
    if (data.toStatus === "CLOSED") update.closedAt = new Date();
    if (data.toStatus === "IN_PROGRESS" && ["COMPLETED", "CLOSED"].includes(job.status)) Object.assign(update, { completedAt: null, closedAt: null });
    if (costs && data.quotedCost !== null) update.quotedCost = data.quotedCost;
    if (costs && data.actualCost !== null) update.actualCost = data.actualCost;
    if (data.contractorRating) update.contractorRating = data.contractorRating;
    if (data.ratingNotes) update.ratingNotes = data.ratingNotes;
    if (data.toStatus === "COMPLETED" && data.note) update.resolutionNotes = data.note;
    const after = await ctx.db.maintenanceJob.update({ where: { id: jobId }, data: update });
    await ctx.db.maintenanceUpdate.create({
      data: { organizationId: ctx.orgId, jobId, userId: ctx.user.id, fromStatus: job.status, toStatus: data.toStatus === job.status ? null : data.toStatus, note: data.note },
    });
    await syncJobExpense(ctx.db, ctx.orgId, jobId);
    const summary = data.toStatus === job.status ? `Note added to ${job.reference}` : `${job.reference} moved to ${labelOf(JOB_STATUS, data.toStatus)}`;
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "MaintenanceJob", entityId: jobId, summary, before: job, after });
    if (data.toStatus !== job.status) await notifyJobChanged(ctx.orgId, jobId, `${job.reference} ${job.title}: now ${labelOf(JOB_STATUS, data.toStatus)}`, ctx.user.id);
    revalidatePath(`/maintenance/${jobId}`);
    return { ok: true, message: data.toStatus === job.status ? "Note added." : `Status changed to ${labelOf(JOB_STATUS, data.toStatus)}.` };
  });
}

export async function deleteJob(jobId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("maintenance.delete");
    const job = await ctx.db.maintenanceJob.findUnique({ where: { id: jobId }, include: { expense: true } });
    if (!job) throw new UserError("Repair not found.");
    if (job.expense) await ctx.db.expense.delete({ where: { id: job.expense.id } });
    await ctx.db.maintenanceJob.delete({ where: { id: jobId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "MaintenanceJob", entityId: jobId, summary: `Deleted repair ${job.reference}: ${job.title}`, before: job });
    revalidatePath("/maintenance");
    return { ok: true, message: "Repair deleted.", redirectTo: "/maintenance" };
  });
}
