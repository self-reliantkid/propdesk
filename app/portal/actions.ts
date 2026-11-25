"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { getCtx } from "@/lib/session";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { checkbox, id, optText, text } from "@/lib/validation";
import { IMAGE_TYPES, saveUpload } from "@/lib/storage";
import { PortalError, submitRepairRequest } from "@/lib/portal";
import { notifyJobChanged } from "@/lib/notify/events";
import { PermissionError } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";

async function tenantCtx() {
  const ctx = await getCtx();
  if (!ctx || ctx.role !== "TENANT" || !ctx.user.tenantId || !env.tenantPortalEnabled) throw new PermissionError("Please sign in again.");
  return ctx as typeof ctx & { user: { tenantId: string } };
}

const repairSchema = z.object({
  unitId: id("Unit"),
  title: text("What is the problem?", 150),
  description: text("Details", 3000),
  location: optText(150),
  urgent: checkbox(),
});

export async function reportRepair(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await tenantCtx();
    rateLimit(`portal-repair:${ctx.user.id}`, 10, 24 * 3600);
    const data = parseForm(repairSchema, fd);
    const photos = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (photos.length > 5) throw new UserError("Please add at most 5 photos.", "photos");
    let job;
    try {
      job = await submitRepairRequest(ctx.db, ctx.orgId, { id: ctx.user.tenantId, name: ctx.user.name, userId: ctx.user.id }, data);
    } catch (e) {
      if (e instanceof PortalError) throw new UserError(e.message, "unitId");
      throw e;
    }
    for (const f of photos) {
      const saved = await saveUpload(ctx.orgId, f, IMAGE_TYPES);
      await ctx.db.document.create({
        data: { organizationId: ctx.orgId, entityType: "MAINTENANCE", entityId: job.id, kind: "BEFORE_PHOTO", propertyId: job.propertyId, fileName: saved.fileName, storedName: saved.storedName, mimeType: saved.mimeType, size: saved.size, uploadedById: ctx.user.id },
      });
    }
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "MaintenanceJob", entityId: job.id, summary: `Tenant reported repair ${job.reference}: ${job.title}` });
    await notifyJobChanged(ctx.orgId, job.id, `Tenant ${ctx.user.name} reported a repair: ${job.title}${data.urgent ? " (urgent)" : ""}`, ctx.user.id);
    revalidatePath("/portal");
    return { ok: true, message: `Thank you. Your request ${job.reference} has been sent.`, redirectTo: `/portal/repairs/${job.id}` };
  });
}

/** Owner creates, resets or switches off a tenant's portal login (from the tenant page). */
export async function managePortalAccount(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await getCtx();
    if (!ctx || !ctx.can("user.manage")) throw new PermissionError();
    if (!env.tenantPortalEnabled) throw new UserError("The tenant portal is switched off (TENANT_PORTAL_ENABLED).");
    const { hashPassword, passwordProblem } = await import("@/lib/login");
    const tenantId = String(fd.get("tenantId") ?? "");
    const op = String(fd.get("op") ?? "");
    const tenant = await ctx.db.tenant.findUnique({ where: { id: tenantId }, include: { user: true } });
    if (!tenant) throw new UserError("Tenant not found.");
    if (op === "disable" || op === "enable") {
      if (!tenant.user) throw new UserError("This tenant has no portal account.");
      await prisma.user.update({ where: { id: tenant.user.id }, data: { active: op === "enable", sessionVersion: { increment: 1 } } });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "User", entityId: tenant.user.id, summary: `${op === "enable" ? "Enabled" : "Disabled"} portal access for ${tenant.fullName}` });
      revalidatePath(`/tenants/${tenantId}`);
      return { ok: true, message: op === "enable" ? "Portal access switched on." : "Portal access switched off." };
    }
    const password = String(fd.get("password") ?? "");
    const problem = passwordProblem(password);
    if (problem) throw new UserError(problem, "password");
    if (tenant.user) {
      await prisma.user.update({ where: { id: tenant.user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, active: true, sessionVersion: { increment: 1 } } });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "User", entityId: tenant.user.id, summary: `Reset portal password for ${tenant.fullName}` });
      revalidatePath(`/tenants/${tenantId}`);
      return { ok: true, message: "New temporary password set. Give it to the tenant; they must change it when they sign in." };
    }
    const email = String(fd.get("email") ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Enter the tenant's email address. They sign in with it.", "email");
    if (await prisma.user.findUnique({ where: { email } })) throw new UserError("This email is already used by another account.", "email");
    const u = await prisma.user.create({
      data: { organizationId: ctx.orgId, email, name: tenant.fullName, phone: tenant.phone, role: "TENANT", tenantId: tenant.id, passwordHash: await hashPassword(password), mustChangePassword: true },
    });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "User", entityId: u.id, summary: `Created portal account for ${tenant.fullName} (${email})` });
    revalidatePath(`/tenants/${tenantId}`);
    return { ok: true, message: "Portal account created. Give the tenant their email and temporary password." };
  });
}
