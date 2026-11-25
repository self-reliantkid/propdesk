"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { checkbox, optEmail, optPhone, optText, phone, text } from "@/lib/validation";

const schema = z.object({
  name: text("Name", 120),
  company: optText(150),
  trade: optText(100),
  phone: phone(),
  altPhone: optPhone("Other phone"),
  email: optEmail(),
  address: optText(300),
  notes: optText(5000),
  active: checkbox(),
});

export async function saveContractor(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("contractor.edit");
    const data = parseForm(schema, fd);
    if (id) {
      const before = await ctx.db.contractor.findUnique({ where: { id } });
      if (!before) throw new UserError("Contractor not found.");
      const after = await ctx.db.contractor.update({ where: { id }, data });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Contractor", entityId: id, summary: `Updated contractor ${after.name}`, before, after });
      revalidatePath(`/contractors/${id}`);
      return { ok: true, message: "Contractor saved." };
    }
    const c = await ctx.db.contractor.create({ data: { ...data, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Contractor", entityId: c.id, summary: `Added contractor ${c.name}` });
    revalidatePath("/contractors");
    return { ok: true, message: "Contractor added.", redirectTo: `/contractors/${c.id}` };
  });
}
