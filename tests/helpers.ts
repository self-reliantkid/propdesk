import { prisma } from "@/lib/db";

export async function resetDb() {
  await prisma.organization.deleteMany({});
  await prisma.loginAttempt.deleteMany({});
  await prisma.backupRecord.deleteMany({});
}

let n = 0;
export async function makeOrg(name = "Test Org") {
  n++;
  const org = await prisma.organization.create({ data: { name: `${name} ${n}`, slug: `test-${Date.now()}-${n}` } });
  const owner = await prisma.user.create({
    data: { organizationId: org.id, name: "Owner", email: `owner${Date.now()}${n}@t.local`, role: "OWNER", passwordHash: "x" },
  });
  return { org, owner };
}
