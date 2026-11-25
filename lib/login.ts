import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { env } from "./env";
import { verifyTotp } from "./totp";

export type LoginResult =
  | { ok: true; userId: string; organizationId: string; name: string }
  | { ok: false; error: "invalid" | "locked" | "disabled" | "totp_required" | "totp_invalid" | "portal_disabled"; minutes?: number };

let dummyHash: string | null = null;
function getDummyHash() {
  if (!dummyHash) dummyHash = bcrypt.hashSync("not-a-real-password", 12);
  return dummyHash;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

/** Number of failed attempts in the current window for this email/IP pair. */
export async function recentFailures(email: string, ip: string) {
  const since = new Date(Date.now() - env.loginWindowMinutes * 60_000);
  return prisma.loginAttempt.count({ where: { email, ip, success: false, createdAt: { gte: since } } });
}

export async function verifyLogin(input: { email: string; password: string; code?: string; ip: string }): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const ip = input.ip || "unknown";

  if ((await recentFailures(email, ip)) >= env.loginMaxAttempts) {
    return { ok: false, error: "locked", minutes: env.loginWindowMinutes };
  }

  const user = await prisma.user.findUnique({ where: { email } });
  // Always run bcrypt so response time doesn't reveal whether the email exists.
  const valid = await verifyPassword(input.password, user?.passwordHash ?? getDummyHash());

  const fail = async (error: Exclude<LoginResult, { ok: true }>["error"]) => {
    await prisma.loginAttempt.create({ data: { email, ip, success: false } });
    if (user) {
      await prisma.auditLog.create({
        data: {
          organizationId: user.organizationId,
          userId: user.id,
          userName: user.name,
          action: "LOGIN_FAILED",
          entityType: "User",
          entityId: user.id,
          summary: `Failed sign-in (${error})`,
          ip,
        },
      });
    }
    return { ok: false as const, error };
  };

  if (!user || !valid) return fail("invalid");
  if (!user.active) return fail("disabled");
  if (user.role === "TENANT" && !env.tenantPortalEnabled) return fail("portal_disabled");

  if (user.totpEnabled && user.totpSecret) {
    if (!input.code) return { ok: false, error: "totp_required" }; // not counted as a failure
    if (!verifyTotp(user.totpSecret, input.code)) return fail("totp_invalid");
  }

  await prisma.loginAttempt.create({ data: { email, ip, success: true } });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await prisma.auditLog.create({
    data: {
      organizationId: user.organizationId,
      userId: user.id,
      userName: user.name,
      action: "LOGIN",
      entityType: "User",
      entityId: user.id,
      summary: "Signed in",
      ip,
    },
  });
  return { ok: true, userId: user.id, organizationId: user.organizationId, name: user.name };
}

// ---- One-time login tickets (60 seconds) ----
function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

const usedTickets = new Map<string, number>();

export function issueLoginTicket(userId: string): string {
  const exp = Date.now() + 60_000;
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = `${userId}.${exp}.${nonce}`;
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function consumeLoginTicket(ticket: string): string | null {
  const parts = ticket.split(".");
  if (parts.length !== 4) return null;
  const [userId, expStr, nonce, sig] = parts;
  const expected = crypto.createHmac("sha256", secret()).update(`${userId}.${expStr}.${nonce}`).digest("hex");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  // single use (per process)
  for (const [k, v] of usedTickets) if (v < Date.now()) usedTickets.delete(k);
  if (usedTickets.has(nonce)) return null;
  usedTickets.set(nonce, exp);
  return userId;
}

/** Password policy shared by all forms. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Use at least 10 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use both letters and numbers.";
  return null;
}
