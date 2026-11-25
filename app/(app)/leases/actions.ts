"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { leaseSchema } from "@/lib/schemas";
import { date, money, oneOf, optDate, optMoney, optText } from "@/lib/validation";
import { addDays, todayIn } from "@/lib/dates";
import { RENT_FREQUENCIES, DEPOSIT_STATUS } from "@/lib/constants";
import { chargeHorizon, createLeaseRecord, LeaseConflictError, syncLeaseCharges, terminateLeaseRecord } from "@/lib/services/leases";

export async function createLease(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("lease.edit");
    const data = parseForm(leaseSchema, fd);
    const [unit, tenant] = await Promise.all([
      ctx.db.unit.findUnique({ where: { id: data.unitId }, include: { property: { select: { name: true } } } }),
      ctx.db.tenant.findUnique({ where: { id: data.tenantId } }),
    ]);
    if (!unit) throw new UserError("Please choose a unit.", "unitId");
    if (!tenant) throw new UserError("Please choose a tenant.", "tenantId");
    try {
      const lease = await createLeaseRecord(ctx.db, ctx.orgId, data, todayIn(ctx.org.timezone));
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Lease", entityId: lease.id, summary: `Created lease for ${tenant.fullName} at ${unit.property.name} ${unit.unitNumber}` });
      revalidatePath("/leases");
      return { ok: true, message: "Lease created. Rent charges have been set up.", redirectTo: `/leases/${lease.id}` };
    } catch (e) {
      if (e instanceof LeaseConflictError) throw new UserError(e.message, "unitId");
      throw e;
    }
  });
}

const editSchema = z.object({
  endDate: optDate("End date"),
  rentAmount: money("Rent amount", { allowZero: false }),
  depositAmount: optMoney("Deposit"),
  depositStatus: oneOf(DEPOSIT_STATUS.values, "Deposit status"),
  depositRefunded: optMoney("Amount refunded"),
  notes: optText(5000),
});

export async function updateLease(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("lease.edit");
    const data = parseForm(editSchema, fd);
    const before = await ctx.db.lease.findUnique({ where: { id } });
    if (!before) throw new UserError("Lease not found.");
    if (data.endDate && data.endDate <= before.startDate) throw new UserError("The end date must be after the start date.", "endDate");
    const after = await ctx.db.lease.update({
      where: { id },
      data: { ...data, depositAmount: data.depositAmount ?? 0, depositRefunded: data.depositRefunded ?? 0 },
    });
    // New rent applies to charges not yet created; shortening the lease removes later charges.
    if (data.endDate && (!before.endDate || data.endDate < before.endDate)) {
      await ctx.db.charge.deleteMany({ where: { leaseId: id, type: "RENT", periodStart: { gt: data.endDate } } });
    }
    await syncLeaseCharges(ctx.db, after, chargeHorizon(todayIn(ctx.org.timezone)));
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Lease", entityId: id, summary: "Updated lease", before, after });
    revalidatePath(`/leases/${id}`);
    return { ok: true, message: "Lease saved." };
  });
}

const renewSchema = z.object({
  startDate: date("New start date"),
  endDate: optDate("New end date"),
  rentAmount: money("New rent", { allowZero: false }),
  frequency: oneOf(RENT_FREQUENCIES.values, "How often rent is paid"),
  notes: optText(2000),
});

export async function renewLease(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("lease.edit");
    const data = parseForm(renewSchema, fd);
    const old = await ctx.db.lease.findUnique({ where: { id }, include: { tenant: true, unit: true, renewedBy: true } });
    if (!old) throw new UserError("Lease not found.");
    if (old.renewedBy) throw new UserError("This lease has already been renewed.");
    if (["TERMINATED"].includes(old.status)) throw new UserError("A terminated lease cannot be renewed. Create a new lease instead.");
    if (data.endDate && data.endDate <= data.startDate) throw new UserError("The end date must be after the start date.", "endDate");
    const today = todayIn(ctx.org.timezone);
    // The old lease ends the day before the new one starts.
    const oldEnd = addDays(data.startDate, -1);
    if (oldEnd < old.startDate) throw new UserError("The new start date must be after the current lease started.", "startDate");
    await ctx.db.charge.deleteMany({ where: { leaseId: id, type: "RENT", periodStart: { gt: oldEnd } } });
    // The old lease stays in force (ACTIVE) until its new end date; the daily job marks it RENEWED after that.
    await ctx.db.lease.update({ where: { id }, data: { endDate: oldEnd, status: oldEnd < today ? "RENEWED" : old.status } });
    const lease = await createLeaseRecord(
      ctx.db,
      ctx.orgId,
      {
        unitId: old.unitId,
        tenantId: old.tenantId,
        startDate: data.startDate,
        endDate: data.endDate,
        rentAmount: data.rentAmount,
        frequency: data.frequency,
        depositAmount: old.depositAmount,
        notes: data.notes,
        previousLeaseId: old.id,
      },
      today,
      { allowOverlapWith: old.id },
    );
    if (old.depositStatus === "HELD") await ctx.db.lease.update({ where: { id: lease.id }, data: { depositStatus: "HELD" } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Lease", entityId: lease.id, summary: `Renewed lease for ${old.tenant.fullName} (unit ${old.unit.unitNumber})` });
    revalidatePath(`/leases/${id}`);
    return { ok: true, message: "Lease renewed.", redirectTo: `/leases/${lease.id}` };
  });
}

const terminateSchema = z.object({
  endDate: date("End date"),
  reason: optText(500),
  depositStatus: oneOf(DEPOSIT_STATUS.values, "Deposit status"),
  depositRefunded: optMoney("Amount refunded"),
});

export async function terminateLease(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("lease.edit");
    const data = parseForm(terminateSchema, fd);
    const lease = await ctx.db.lease.findUnique({ where: { id }, include: { tenant: true, renewedBy: true } });
    if (!lease) throw new UserError("Lease not found.");
    if (["TERMINATED", "RENEWED"].includes(lease.status)) throw new UserError("This lease has already ended.");
    if (lease.renewedBy) throw new UserError("This lease has already been renewed. End the newer lease instead.");
    if (data.endDate < lease.startDate) throw new UserError("The end date cannot be before the lease started.", "endDate");
    const before = lease;
    const after = await terminateLeaseRecord(ctx.db, id, data.endDate, data.reason, todayIn(ctx.org.timezone));
    await ctx.db.lease.update({ where: { id }, data: { depositStatus: data.depositStatus, depositRefunded: data.depositRefunded ?? 0 } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Lease", entityId: id, summary: `Ended lease for ${lease.tenant.fullName}${data.reason ? `: ${data.reason}` : ""}`, before, after });
    revalidatePath(`/leases/${id}`);
    return { ok: true, message: "Lease ended. Future rent charges were removed." };
  });
}

export async function deleteLease(id: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("lease.edit");
    const lease = await ctx.db.lease.findUnique({ where: { id }, include: { _count: { select: { payments: true } }, tenant: true, renewedBy: true } });
    if (!lease) throw new UserError("Lease not found.");
    if (lease._count.payments) throw new UserError("This lease has payments recorded, so it can't be deleted. End it instead.");
    if (lease.renewedBy) throw new UserError("This lease has been renewed. Delete the newer lease first.");
    await ctx.db.lease.delete({ where: { id } });
    if (lease.previousLeaseId) await ctx.db.lease.update({ where: { id: lease.previousLeaseId }, data: { status: "ACTIVE" } }).catch(() => null);
    const active = await ctx.db.lease.count({ where: { unitId: lease.unitId, status: "ACTIVE" } });
    if (!active) await ctx.db.unit.update({ where: { id: lease.unitId }, data: { status: "VACANT" } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Lease", entityId: id, summary: `Deleted lease for ${lease.tenant.fullName}`, before: lease });
    revalidatePath("/leases");
    return { ok: true, message: "Lease deleted.", redirectTo: "/leases" };
  });
}
