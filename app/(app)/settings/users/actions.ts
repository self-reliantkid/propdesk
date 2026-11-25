"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { checkbox, email, oneOf, optPhone, text } from "@/lib/validation";
import { hashPassword, passwordProblem } from "@/lib/login";
import { audit } from "@/lib/audit";
import { STAFF_ROLES } from "@/lib/constants";

const base = z.object({
  name: text("Full name", 120),
  email: email(),
  phone: optPhone(),
  role: oneOf(STAFF_ROLES, "Role"),
});

async function setAssignments(orgId: string, userId: string, propertyIds: string[]) {
  const valid = await prisma.property.findMany({ where: { organizationId: orgId, id: { in: propertyIds } }, select: { id: true } });
  await prisma.propertyAssignment.deleteMany({ where: { userId, organizationId: orgId } });
  if (valid.length) {
    await prisma.propertyAssignment.createMany({ data: valid.map((p) => ({ organizationId: orgId, userId, propertyId: p.id })) });
  }
}

async function assertNotLastOwner(orgId: string, userId: string) {
  const owners = await prisma.user.count({ where: { organizationId: orgId, role: "OWNER", active: true, id: { not: userId } } });
  if (owners === 0) throw new UserError("There must always be at least one active Owner account.");
}

export async function createUser(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("user.manage");
    const data = parseForm(base.extend({ password: z.string() }), fd);
    const problem = passwordProblem(data.password);
    if (problem) throw new UserError(problem, "password");
    if (await prisma.user.findUnique({ where: { email: data.email } })) throw new UserError("Another account already uses this email address.", "email");
    const user = await prisma.user.create({
      data: {
        organizationId: ctx.orgId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        role: data.role,
        passwordHash: await hashPassword(data.password),
        mustChangePassword: true,
      },
    });
    await setAssignments(ctx.orgId, user.id, fd.getAll("propertyIds").map(String));
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "User", entityId: user.id, summary: `Created ${data.role.toLowerCase()} account for ${data.name}` });
    revalidatePath("/settings/users");
    return { ok: true, message: `Account created for ${data.name}. Give them their temporary password.` };
  });
}

export async function updateUser(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("user.manage");
    const data = parseForm(base.extend({ active: checkbox() }), fd);
    const before = await prisma.user.findFirst({ where: { id: userId, organizationId: ctx.orgId } });
    if (!before) throw new UserError("Account not found.");
    if (before.role === "TENANT") throw new UserError("Tenant portal accounts are managed from the tenant's page.");
    if ((before.role === "OWNER" && data.role !== "OWNER") || !data.active) {
      if (before.role === "OWNER") await assertNotLastOwner(ctx.orgId, userId);
    }
    if (userId === ctx.user.id && !data.active) throw new UserError("You cannot switch off your own account.");
    if (data.email !== before.email && (await prisma.user.findUnique({ where: { email: data.email } })))
      throw new UserError("Another account already uses this email address.", "email");
    const roleOrActiveChanged = before.role !== data.role || before.active !== data.active;
    const after = await prisma.user.update({
      where: { id: userId },
      data: { ...data, ...(roleOrActiveChanged ? { sessionVersion: { increment: 1 } } : {}) },
    });
    await setAssignments(ctx.orgId, userId, fd.getAll("propertyIds").map(String));
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "User", entityId: userId, summary: `Updated account for ${after.name}`, before, after });
    revalidatePath("/settings/users");
    return { ok: true, message: "Account updated." };
  });
}

export async function resetUserPassword(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("user.manage");
    const password = String(fd.get("password") ?? "");
    const problem = passwordProblem(password);
    if (problem) throw new UserError(problem, "password");
    const user = await prisma.user.findFirst({ where: { id: userId, organizationId: ctx.orgId } });
    if (!user) throw new UserError("Account not found.");
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(password), sessionVersion: { increment: 1 }, mustChangePassword: true, totpEnabled: fd.get("resetTotp") === "on" ? false : user.totpEnabled, totpSecret: fd.get("resetTotp") === "on" ? null : user.totpSecret },
    });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "User", entityId: userId, summary: `Reset password for ${user.name}${fd.get("resetTotp") === "on" ? " and removed two-step sign-in" : ""}` });
    return { ok: true, message: "Password reset. They have been signed out everywhere." };
  });
}
