// Creates a new client organisation with its first Owner account.
// Usage: npm run org:create -- --name "Mensah Properties" --owner-name "Kofi Mensah" --email kofi@example.com --password "TempPass123"
import { prisma } from "@/lib/db";
import { hashPassword, passwordProblem } from "@/lib/login";
import { seedOrgDefaults } from "@/lib/defaults";
import { env } from "@/lib/env";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const name = arg("name");
  const ownerName = arg("owner-name");
  const email = arg("email")?.toLowerCase();
  const password = arg("password");
  if (!name || !ownerName || !email || !password) {
    console.error('Usage: npm run org:create -- --name "Org name" --owner-name "Owner" --email owner@example.com --password "TempPass123" [--currency GHS] [--timezone Africa/Accra]');
    process.exit(1);
  }
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if (await prisma.user.findUnique({ where: { email } })) throw new Error(`A user with email ${email} already exists.`);
  const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  let slug = slugBase;
  for (let n = 2; await prisma.organization.findUnique({ where: { slug } }); n++) slug = `${slugBase}-${n}`;
  const org = await prisma.organization.create({
    data: {
      name,
      slug,
      currency: arg("currency") ?? env.defaultCurrency,
      timezone: arg("timezone") ?? env.defaultTimezone,
      dateFormat: env.defaultDateFormat,
    },
  });
  await seedOrgDefaults(prisma, org.id);
  await prisma.user.create({
    data: { organizationId: org.id, name: ownerName, email, role: "OWNER", passwordHash: await hashPassword(password), mustChangePassword: true },
  });
  console.log(`Created organisation "${name}" (${org.id}) with owner ${email}.`);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
