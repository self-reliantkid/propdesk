"use server";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { tenantSchema } from "@/lib/schemas";


export async function createTenant(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("tenant.edit");
    const data = parseForm(tenantSchema, fd);
    const t = await ctx.db.tenant.create({ data: { ...data, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Tenant", entityId: t.id, summary: `Added tenant ${t.fullName}` });
    revalidatePath("/tenants");
    const next = String(fd.get("next") ?? "");
    return { ok: true, message: "Tenant added.", redirectTo: next === "lease" ? `/leases/new?tenantId=${t.id}` : `/tenants/${t.id}` };
  });
}

export async function updateTenant(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("tenant.edit");
    const data = parseForm(tenantSchema, fd);
    const before = await ctx.db.tenant.findUnique({ where: { id } });
    if (!before) throw new UserError("Tenant not found.");
    const after = await ctx.db.tenant.update({ where: { id }, data });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Tenant", entityId: id, summary: `Updated tenant ${after.fullName}`, before, after });
    revalidatePath(`/tenants/${id}`);
    return { ok: true, message: "Tenant saved.", redirectTo: `/tenants/${id}` };
  });
}

export async function setTenantArchived(id: string, archived: boolean): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("tenant.edit");
    if (archived && (await ctx.db.lease.count({ where: { tenantId: id, status: { in: ["ACTIVE", "UPCOMING"] } } })))
      throw new UserError("This tenant still has an active lease. End the lease first.");
    const t = await ctx.db.tenant.update({ where: { id }, data: { archived } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Tenant", entityId: id, summary: `${archived ? "Archived" : "Restored"} tenant ${t.fullName}` });
    revalidatePath(`/tenants/${id}`);
    return { ok: true, message: archived ? "Tenant archived." : "Tenant restored." };
  });
}

export async function deleteTenant(id: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("tenant.edit");
    const t = await ctx.db.tenant.findUnique({ where: { id }, include: { _count: { select: { leases: true } } } });
    if (!t) throw new UserError("Tenant not found.");
    if (t._count.leases) throw new UserError("This tenant has lease history, so the record must be kept. Archive it instead.");
    await ctx.db.tenant.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Tenant", entityId: id, summary: `Deleted tenant ${t.fullName}`, before: t });
    revalidatePath("/tenants");
    return { ok: true, message: "Tenant deleted.", redirectTo: "/tenants" };
  });
}
