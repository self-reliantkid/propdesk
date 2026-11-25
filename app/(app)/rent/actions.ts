"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { date, id, money, oneOf, optText, text } from "@/lib/validation";
import { CHARGE_TYPES, PAYMENT_METHODS } from "@/lib/constants";
import { addDays, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { recordPayment } from "@/lib/services/payments";
import { notifyPaymentReceived } from "@/lib/notify/events";

const paySchema = z.object({
  leaseId: id("Lease"),
  amount: money("Amount", { allowZero: false }),
  paidAt: date("Payment date"),
  method: oneOf(PAYMENT_METHODS.values, "Payment method"),
  reference: optText(100),
  notes: optText(1000),
});

export async function recordPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("rent.record");
    const data = parseForm(paySchema, fd);
    const today = todayIn(ctx.org.timezone);
    if (data.paidAt > addDays(today, 1)) throw new UserError("The payment date can't be in the future.", "paidAt");
    const lease = await ctx.db.lease.findUnique({ where: { id: data.leaseId }, include: { tenant: true, unit: { include: { property: true } } } });
    if (!lease) throw new UserError("Please choose a lease.", "leaseId");
    if (data.reference) {
      const dup = await ctx.db.payment.findFirst({ where: { reference: data.reference, method: data.method, voided: false, leaseId: data.leaseId } });
      if (dup && fd.get("confirmDuplicate") !== "on")
        throw new UserError(`A payment with reference "${data.reference}" was already recorded (${dup.receiptNo}). Tick "Record anyway" if this is a different payment.`, "reference");
    }
    const r = await recordPayment(ctx.db, ctx.orgId, { ...data, recordedById: ctx.user.id }, today);
    await audit({
      orgId: ctx.orgId,
      user: ctx.user,
      action: "CREATE",
      entityType: "Payment",
      entityId: r.payment.id,
      summary: `Recorded ${r.kind.toLowerCase()} payment ${r.payment.receiptNo} of ${formatMoney(data.amount, ctx.org.currency)} from ${lease.tenant.fullName}`,
    });
    if (fd.get("sendReceipt") === "on") await notifyPaymentReceived(ctx.orgId, r.payment.id);
    revalidatePath("/rent");
    revalidatePath(`/leases/${lease.id}`);
    revalidatePath(`/tenants/${lease.tenantId}`);
    const kindText = r.kind === "PARTIAL" ? "Part payment" : r.kind === "ADVANCE" ? "Advance payment" : "Payment";
    return { ok: true, message: `${kindText} recorded. Receipt ${r.payment.receiptNo}.`, redirectTo: `/rent/payments/${r.payment.id}` };
  });
}

export async function voidPayment(paymentId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("rent.void");
    const reason = parseForm(z.object({ reason: text("Reason", 300) }), fd).reason;
    const p = await ctx.db.payment.findUnique({ where: { id: paymentId }, include: { tenant: true } });
    if (!p) throw new UserError("Payment not found.");
    if (p.voided) throw new UserError("This payment is already cancelled.");
    await ctx.db.payment.update({ where: { id: paymentId }, data: { voided: true, voidReason: reason } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Payment", entityId: paymentId, summary: `Cancelled payment ${p.receiptNo} (${formatMoney(p.amount, ctx.org.currency)}, ${p.tenant.fullName}): ${reason}` });
    revalidatePath(`/rent/payments/${paymentId}`);
    revalidatePath("/rent");
    return { ok: true, message: "Payment cancelled. The balance has been updated." };
  });
}

const chargeSchema = z.object({
  type: oneOf(CHARGE_TYPES.values, "Charge type"),
  description: text("Description", 200),
  amount: money("Amount", { allowZero: false }),
  dueDate: date("Due date"),
});

export async function addCharge(leaseId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("rent.record");
    const data = parseForm(chargeSchema, fd);
    const lease = await ctx.db.lease.findUnique({ where: { id: leaseId } });
    if (!lease) throw new UserError("Lease not found.");
    // periodStart must be unique per lease+type; use due date plus a millisecond offset when needed
    let periodStart = data.dueDate;
    while (await ctx.db.charge.findFirst({ where: { leaseId, type: data.type, periodStart } })) periodStart = new Date(periodStart.getTime() + 1000);
    const c = await ctx.db.charge.create({ data: { organizationId: ctx.orgId, leaseId, ...data, periodStart, periodEnd: data.dueDate } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Charge", entityId: c.id, summary: `Added charge "${data.description}" ${formatMoney(data.amount, ctx.org.currency)}` });
    revalidatePath(`/leases/${leaseId}`);
    return { ok: true, message: "Charge added." };
  });
}

export async function deleteCharge(chargeId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("rent.void");
    const c = await ctx.db.charge.findUnique({ where: { id: chargeId } });
    if (!c) throw new UserError("Charge not found.");
    await ctx.db.charge.delete({ where: { id: chargeId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Charge", entityId: chargeId, summary: `Removed charge "${c.description}" ${formatMoney(c.amount, ctx.org.currency)}`, before: c });
    revalidatePath(`/leases/${c.leaseId}`);
    return { ok: true, message: "Charge removed." };
  });
}
