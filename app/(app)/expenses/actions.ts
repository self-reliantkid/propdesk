"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { date, id, money, oneOf, optId, optText, text } from "@/lib/validation";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { DOCUMENT_TYPES, saveUpload, UploadError } from "@/lib/storage";

const schema = z.object({
  propertyId: id("Property"),
  unitId: optId(),
  category: oneOf(EXPENSE_CATEGORIES.values, "Category"),
  description: text("Description", 300),
  amount: money("Amount", { allowZero: false }),
  date: date("Date"),
  vendor: optText(150),
  reference: optText(100),
  paymentMethod: optText(50),
  notes: optText(2000),
});

export async function saveExpense(expenseId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("expense.edit");
    const data = parseForm(schema, fd);
    if (!(await ctx.db.property.findUnique({ where: { id: data.propertyId } }))) throw new UserError("Please choose a property.", "propertyId");
    if (data.unitId && !(await ctx.db.unit.findFirst({ where: { id: data.unitId, propertyId: data.propertyId } }))) throw new UserError("That unit is not in this property.", "unitId");
    let expense;
    if (expenseId) {
      const before = await ctx.db.expense.findUnique({ where: { id: expenseId } });
      if (!before) throw new UserError("Expense not found.");
      if (before.maintenanceJobId) throw new UserError("This expense comes from a repair job. Change the cost on the repair instead.");
      expense = await ctx.db.expense.update({ where: { id: expenseId }, data });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Expense", entityId: expenseId, summary: `Updated expense "${expense.description}"`, before, after: expense });
    } else {
      expense = await ctx.db.expense.create({ data: { ...data, organizationId: ctx.orgId } });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Expense", entityId: expense.id, summary: `Recorded expense "${expense.description}" ${formatMoney(expense.amount, ctx.org.currency)}` });
    }
    const files = fd.getAll("receipt").filter((f): f is File => typeof f === "object" && "size" in f && f.size > 0);
    for (const f of files) {
      try {
        const s = await saveUpload(ctx.orgId, f, DOCUMENT_TYPES);
        await ctx.db.document.create({ data: { organizationId: ctx.orgId, entityType: "EXPENSE", entityId: expense.id, kind: "RECEIPT", propertyId: expense.propertyId, uploadedById: ctx.user.id, ...s } });
      } catch (e) {
        if (e instanceof UploadError) return { ok: true, message: `Expense saved, but the receipt was not uploaded: ${e.message}`, redirectTo: `/expenses/${expense.id}` };
        throw e;
      }
    }
    revalidatePath("/expenses");
    return { ok: true, message: "Expense saved.", redirectTo: expenseId ? `/expenses/${expense.id}` : "/expenses" };
  });
}

export async function deleteExpense(expenseId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("expense.edit");
    const e = await ctx.db.expense.findUnique({ where: { id: expenseId } });
    if (!e) throw new UserError("Expense not found.");
    if (e.maintenanceJobId) throw new UserError("This expense comes from a repair job. Reopen or cancel the repair to remove it.");
    await ctx.db.expense.delete({ where: { id: expenseId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Expense", entityId: expenseId, summary: `Deleted expense "${e.description}" ${formatMoney(e.amount, ctx.org.currency)}`, before: e });
    revalidatePath("/expenses");
    return { ok: true, message: "Expense deleted.", redirectTo: "/expenses" };
  });
}
