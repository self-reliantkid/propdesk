// Runs when the app container starts. On an empty database it either loads the demo data
// (SEED_DEMO=true) or creates the first client organisation from INITIAL_* settings.
// Once any organisation exists it does nothing, so it is safe on every start.
import { execFileSync } from "node:child_process";
import { prisma } from "@/lib/db";
import { hashPassword, passwordProblem } from "@/lib/login";
import { seedOrgDefaults } from "@/lib/defaults";
import { env } from "@/lib/env";

async function main() {
  if (await prisma.organization.count()) return;
  if (["1", "true", "yes"].includes((process.env.SEED_DEMO ?? "").toLowerCase())) {
    console.log("[first-run] Empty database: loading demo data (SEED_DEMO=true)");
    execFileSync("npx", ["tsx", "prisma/seed.ts"], { stdio: "inherit" });
    return;
  }
  const name = process.env.INITIAL_ORG_NAME;
  const ownerName = process.env.INITIAL_OWNER_NAME;
  const email = process.env.INITIAL_OWNER_EMAIL?.toLowerCase();
  const password = process.env.INITIAL_OWNER_PASSWORD;
  if (name && ownerName && email && password) {
    const problem = passwordProblem(password);
    if (problem) throw new Error(`INITIAL_OWNER_PASSWORD: ${problem}`);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "org";
    const org = await prisma.organization.create({ data: { name, slug, currency: env.defaultCurrency, timezone: env.defaultTimezone, dateFormat: env.defaultDateFormat } });
    await seedOrgDefaults(prisma, org.id);
    await prisma.user.create({ data: { organizationId: org.id, name: ownerName, email, role: "OWNER", passwordHash: await hashPassword(password), mustChangePassword: true } });
    console.log(`[first-run] Created organisation "${name}" with owner ${email}. They will be asked to change the password at first sign-in.`);
    return;
  }
  console.log(
    "[first-run] The database has no organisations yet. Either set SEED_DEMO=true, set INITIAL_ORG_NAME / INITIAL_OWNER_NAME / INITIAL_OWNER_EMAIL / INITIAL_OWNER_PASSWORD, " +
      'or run: docker compose exec app npm run org:create -- --name "Org" --owner-name "Name" --email you@example.com --password "TempPass123"',
  );
}

main()
  .catch((e) => {
    console.error("[first-run]", e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
