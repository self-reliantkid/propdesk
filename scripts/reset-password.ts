// Sets a temporary password for any user (for example an Owner who is locked out).
// The user must choose a new password at next sign-in, and all their sessions end.
// Usage: npm run user:reset-password -- --email kofi@example.com --password "TempPass123" [--disable-2fa]
import { prisma } from "@/lib/db";
import { hashPassword, passwordProblem } from "@/lib/login";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.toLowerCase();
  const password = arg("password");
  if (!email || !password) {
    console.error('Usage: npm run user:reset-password -- --email user@example.com --password "TempPass123" [--disable-2fa]');
    process.exit(1);
  }
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No user with email ${email}.`);
  const disable2fa = process.argv.includes("--disable-2fa");
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
      active: true,
      sessionVersion: { increment: 1 },
      ...(disable2fa ? { totpEnabled: false, totpSecret: null } : {}),
    },
  });
  await prisma.loginAttempt.deleteMany({ where: { email } });
  await prisma.auditLog.create({
    data: { organizationId: user.organizationId, action: "UPDATE", entityType: "User", entityId: user.id, userName: "Administrator (command line)", summary: `Password reset from the command line${disable2fa ? " (two-step verification switched off)" : ""}` },
  });
  console.log(`Temporary password set for ${email}.${disable2fa ? " Two-step verification switched off." : ""} They must change it at next sign-in.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
