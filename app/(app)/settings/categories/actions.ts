"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { checkbox, optInt, optText, text } from "@/lib/validation";

const schema = z.object({
  name: text("Name", 80),
  description: optText(300),
  defectTypes: optText(3000),
  active: checkbox(),
  sortOrder: optInt("Order", 0, 1000),
});

export async function saveCategory(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("inspection.manage");
    const data = parseForm(schema, fd);
    const clean = { ...data, sortOrder: data.sortOrder ?? 0, defectTypes: data.defectTypes?.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join("\n") ?? null };
    const clash = await ctx.db.defectCategory.findFirst({ where: { name: clean.name, ...(id ? { id: { not: id } } : {}) } });
    if (clash) throw new UserError("A category with this name already exists.", "name");
    if (id) {
      const before = await ctx.db.defectCategory.findUnique({ where: { id } });
      const after = await ctx.db.defectCategory.update({ where: { id }, data: clean });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "DefectCategory", entityId: id, summary: `Updated repair category ${after.name}`, before, after });
    } else {
      const c = await ctx.db.defectCategory.create({ data: { ...clean, organizationId: ctx.orgId } });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "DefectCategory", entityId: c.id, summary: `Added repair category ${c.name}` });
    }
    revalidatePath("/settings/categories");
    return { ok: true, message: "Category saved." };
  });
}
