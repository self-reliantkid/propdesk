"use server";
import { z } from "zod";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { issueLoginTicket, verifyLogin } from "@/lib/login";
import { clientIp } from "@/lib/session";
import type { ActionState } from "@/lib/actions";
import { prisma } from "@/lib/db";

const schema = z.object({
  email: z.string().trim().min(1, { error: "Please enter your email address." }),
  password: z.string().min(1, { error: "Please enter your password." }),
  code: z.string().trim().optional(),
});

const MESSAGES: Record<string, string> = {
  invalid: "That email and password don't match. Please try again.",
  disabled: "This account has been switched off. Please contact the owner of your account.",
  totp_invalid: "That 6-digit code is not correct. Check your authenticator app and try again.",
  portal_disabled: "The tenant portal is not switched on for this account.",
};

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(fd));
  const values = { email: String(fd.get("email") ?? "") };
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] = i.message;
    return { ok: false, error: "Please fill in the highlighted fields.", fieldErrors, values };
  }
  const r = await verifyLogin({ ...parsed.data, ip: await clientIp() });
  if (!r.ok) {
    if (r.error === "totp_required") return { ok: false, data: { needCode: true }, values };
    if (r.error === "locked")
      return { ok: false, error: `Too many attempts. For your security, please wait ${r.minutes} minutes and try again.`, values };
    return { ok: false, error: MESSAGES[r.error], values, data: { needCode: r.error === "totp_invalid" } };
  }
  const user = await prisma.user.findUnique({ where: { id: r.userId }, select: { role: true } });
  try {
    await signIn("credentials", { ticket: issueLoginTicket(r.userId), redirect: false });
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: MESSAGES.invalid, values };
    throw e;
  }
  const next = String(fd.get("next") ?? "");
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : null;
  return { ok: true, redirectTo: user?.role === "TENANT" ? "/portal" : safeNext ?? "/dashboard" };
}
