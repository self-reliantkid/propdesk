// Demo data seed (extended in later phases).
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/login";
import { seedOrgDefaults } from "@/lib/defaults";

export const DEMO_PASSWORD = "Demo12345!";

async function main() {
  await prisma.organization.deleteMany({ where: { slug: "demo" } });
  const org = await prisma.organization.create({
    data: { name: "Asante Property Holdings", slug: "demo", phone: "+233 24 555 0100", email: "office@asanteproperties.example", address: "14 Liberation Road, Airport Residential, Accra" },
  });
  await seedOrgDefaults(prisma, org.id);
  const pw = await hashPassword(DEMO_PASSWORD);
  await prisma.user.createMany({
    data: [
      { organizationId: org.id, name: "Ama Asante", email: "owner@demo.local", role: "OWNER", passwordHash: pw },
      { organizationId: org.id, name: "Kwame Boateng", email: "manager@demo.local", role: "MANAGER", passwordHash: pw, phone: "+233 20 111 2233" },
      { organizationId: org.id, name: "Yaw Mensah", email: "caretaker@demo.local", role: "CARETAKER", passwordHash: pw, phone: "+233 24 999 8877" },
    ],
  });
  console.log("Seeded demo organisation. Sign in with owner@demo.local / " + DEMO_PASSWORD);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
