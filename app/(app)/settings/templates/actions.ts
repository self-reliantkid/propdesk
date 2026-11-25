"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { checkbox, optText, text } from "@/lib/validation";

const tplSchema = z.object({ name: text("Checklist name", 120), description: optText(500), active: checkbox() });

export async function saveTemplate(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("inspection.manage");
    const data = parseForm(tplSchema, fd);
    if (id) {
      await ctx.db.inspectionTemplate.update({ where: { id }, data });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "InspectionTemplate", entityId: id, summary: `Updated checklist ${data.name}` });
      revalidatePath(`/settings/templates/${id}`);
      return { ok: true, message: "Checklist saved." };
    }
    const t = await ctx.db.inspectionTemplate.create({ data: { ...data, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "InspectionTemplate", entityId: t.id, summary: `Created checklist ${t.name}` });
    return { ok: true, message: "Checklist created. Now add its items.", redirectTo: `/settings/templates/${t.id}` };
  });
}

const itemSchema = z.object({
  section: text("Section", 80),
  label: text("Item", 200),
  guidance: optText(500),
  categoryId: z.preprocess((v) => (v ? String(v) : null), z.string().nullable()),
});

export async function saveTemplateItem(templateId: string, itemId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("inspection.manage");
    const data = parseForm(itemSchema, fd);
    if (!(await ctx.db.inspectionTemplate.findUnique({ where: { id: templateId } }))) throw new UserError("Checklist not found.");
    if (data.categoryId && !(await ctx.db.defectCategory.findUnique({ where: { id: data.categoryId } }))) throw new UserError("Category not found.", "categoryId");
    if (itemId) await ctx.db.inspectionTemplateItem.update({ where: { id: itemId }, data });
    else {
      const max = await ctx.db.inspectionTemplateItem.aggregate({ where: { templateId }, _max: { sortOrder: true } });
      await ctx.db.inspectionTemplateItem.create({ data: { ...data, templateId, organizationId: ctx.orgId, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
    }
    revalidatePath(`/settings/templates/${templateId}`);
    return { ok: true, message: "Item saved." };
  });
}

export async function deleteTemplateItem(itemId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("inspection.manage");
    const item = await ctx.db.inspectionTemplateItem.findUnique({ where: { id: itemId } });
    if (!item) throw new UserError("Item not found.");
    await ctx.db.inspectionTemplateItem.delete({ where: { id: itemId } });
    revalidatePath(`/settings/templates/${item.templateId}`);
    return { ok: true, message: "Item removed." };
  });
}

export async function moveTemplateItem(itemId: string, dir: -1 | 1): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("inspection.manage");
    const item = await ctx.db.inspectionTemplateItem.findUnique({ where: { id: itemId } });
    if (!item) throw new UserError("Item not found.");
    const items = await ctx.db.inspectionTemplateItem.findMany({ where: { templateId: item.templateId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
    const idx = items.findIndex((i) => i.id === itemId);
    const swap = items[idx + dir];
    if (swap) {
      const order = items.map((i) => i.id);
      [order[idx], order[idx + dir]] = [order[idx + dir], order[idx]];
      for (let i = 0; i < order.length; i++) await ctx.db.inspectionTemplateItem.update({ where: { id: order[i] }, data: { sortOrder: i } });
    }
    revalidatePath(`/settings/templates/${item.templateId}`);
    return { ok: true };
  });
}
