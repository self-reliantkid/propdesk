"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { signIn } from "@/auth";
import { handle, UserError, type ActionState } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { hashPassword, issueLoginTicket, passwordProblem, verifyPassword } from "@/lib/login";
import { getCtx } from "@/lib/session";
import { generateSecret, verifyTotp } from "@/lib/totp";
import { audit } from "@/lib/audit";
import { PermissionError } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";

async function me() {
  const ctx = await getCtx();
  if (!ctx) throw new PermissionError("Your session has ended. Please sign in again.");
  return ctx;
}

export async function changePassword(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await me();
    rateLimit(`pw:${ctx.user.id}`, 5, 15 * 60);
    const data = z
      .object({ current: z.string().min(1, { error: "Please enter your current password." }), next: z.string(), confirm: z.string() })
      .parse(Object.fromEntries(fd));
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
    if (!(await verifyPassword(data.current, user.passwordHash))) throw new UserError("Your current password is not correct.", "current");
    const problem = passwordProblem(data.next);
    if (problem) throw new UserError(problem, "next");
    if (data.next !== data.confirm) throw new UserError("The two new passwords don't match.", "confirm");
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(data.next), sessionVersion: { increment: 1 }, mustChangePassword: false },
    });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "User", entityId: user.id, summary: "Changed own password" });
    // Other devices are signed out (session version changed); refresh this device's session.
    await signIn("credentials", { ticket: issueLoginTicket(user.id), redirect: false });
    return { ok: true, message: "Password changed. Other devices have been signed out." };
  });
}

export async function startTotpSetup(): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await me();
    if (ctx.user.totpEnabled) throw new UserError("Two-step sign-in is already switched on.");
    const secret = generateSecret();
    await prisma.user.update({ where: { id: ctx.user.id }, data: { totpSecret: secret } });
    revalidatePath("/account");
    return { ok: true, message: "Scan the code with your authenticator app." };
  });
}

export async function confirmTotp(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await me();
    rateLimit(`totp:${ctx.user.id}`, 8, 15 * 60);
    const code = String(fd.get("code") ?? "");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
    if (!user.totpSecret) throw new UserError("Please start the setup again.");
    if (!verifyTotp(user.totpSecret, code)) throw new UserError("That code is not correct. Check the time on your phone and try again.", "code");
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "SETTINGS", entityType: "User", entityId: user.id, summary: "Enabled two-step sign-in" });
    revalidatePath("/account");
    return { ok: true, message: "Two-step sign-in is now on." };
  });
}

export async function disableTotp(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await me();
    rateLimit(`totp:${ctx.user.id}`, 8, 15 * 60);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
    if (!user.totpSecret || !verifyTotp(user.totpSecret, String(fd.get("code") ?? ""))) throw new UserError("That code is not correct.", "code");
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "SETTINGS", entityType: "User", entityId: user.id, summary: "Disabled two-step sign-in" });
    revalidatePath("/account");
    return { ok: true, message: "Two-step sign-in is now off." };
  });
}

export async function updateNotificationPrefs(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await me();
    const emailNotifications = fd.get("emailNotifications") === "on";
    await prisma.user.update({ where: { id: ctx.user.id }, data: { emailNotifications } });
    revalidatePath("/account");
    return { ok: true, message: emailNotifications ? "You will get reminder emails." : "Reminder emails switched off. You will still see them in the app." };
  });
}
