// Demo data: one client organisation ("Asante Property Holdings") with three properties, units,
// tenants, leases, a year of rent payments, expenses, maintenance jobs, inspections, preventive
// schedules and contractors. All dates are relative to today, so the demo always looks current.
// Re-running the seed replaces the demo organisation only; other organisations are untouched.
//
//   npm run db:seed
import { prisma, scopedDb } from "@/lib/db";
import { hashPassword } from "@/lib/login";
import { seedOrgDefaults } from "@/lib/defaults";
import { addDays, addMonths, startOfMonth, todayIn } from "@/lib/dates";
import { createLeaseRecord, terminateLeaseRecord } from "@/lib/services/leases";
import { recordPayment } from "@/lib/services/payments";
import { createJob, syncJobExpense } from "@/lib/services/maintenance";
import { modelOrder } from "@/lib/backup";
import { runDailyJobs } from "@/lib/jobs/daily";

export const DEMO_PASSWORD = "Demo12345!";
const GHS = (cedis: number) => Math.round(cedis * 100);

// Small deterministic random generator so every seed looks the same.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

async function removeDemoOrg() {
  const org = await prisma.organization.findUnique({ where: { slug: "demo" } });
  if (!org) return;
  // Delete children before parents (some relations are RESTRICT on purpose).
  for (const m of [...modelOrder()].reverse()) {
    if (m.name === "Organization") continue;
    const delegate = (prisma as unknown as Record<string, { deleteMany: (a: unknown) => Promise<unknown> }>)[m.delegate];
    await delegate.deleteMany({ where: { organizationId: org.id } }).catch(() => null);
  }
  await prisma.organization.delete({ where: { id: org.id } });
}

async function main() {
  await removeDemoOrg();
  const org = await prisma.organization.create({
    data: {
      name: "Asante Property Holdings",
      slug: "demo",
      phone: "+233 24 555 0100",
      email: "office@asanteproperties.example",
      address: "14 Liberation Road, Airport Residential, Accra",
      currency: "GHS",
      timezone: "Africa/Accra",
    },
  });
  await seedOrgDefaults(prisma, org.id);
  const db = scopedDb(org.id);
  const today = todayIn(org.timezone);

  // ---------------------------------------------------------------- users
  const pw = await hashPassword(DEMO_PASSWORD);
  const owner = await prisma.user.create({ data: { organizationId: org.id, name: "Ama Asante", email: "owner@demo.local", role: "OWNER", passwordHash: pw, phone: "+233 24 555 0101" } });
  const manager = await prisma.user.create({ data: { organizationId: org.id, name: "Kwame Boateng", email: "manager@demo.local", role: "MANAGER", passwordHash: pw, phone: "+233 20 111 2233" } });
  const caretaker = await prisma.user.create({ data: { organizationId: org.id, name: "Yaw Mensah", email: "caretaker@demo.local", role: "CARETAKER", passwordHash: pw, phone: "+233 24 999 8877" } });

  // ---------------------------------------------------------------- properties and units
  const palm = await db.property.create({
    data: {
      organizationId: org.id, name: "Palm Court Apartments", address: "7 Palm Close, East Legon", city: "Accra", region: "Greater Accra", gpsAddress: "GA-345-6789",
      type: "APARTMENT_BLOCK", plannedUnits: 6, size: 1450, yearBuilt: 2016, purchaseDate: new Date("2017-03-01"), purchasePrice: GHS(2_400_000),
      insuranceProvider: "Enterprise Insurance", insurancePolicyNo: "EIC-PR-44821", insuranceRenewalDate: addDays(today, 25),
      notes: "Two-storey block, 6 flats. Borehole and polytank on roof slab.",
    },
  });
  const osu = await db.property.create({
    data: {
      organizationId: org.id, name: "Osu Family House", address: "22 Ring Road East, Osu", city: "Accra", region: "Greater Accra", gpsAddress: "GA-021-4410",
      type: "HOUSE", plannedUnits: 2, size: 420, yearBuilt: 2004, purchaseDate: new Date("2012-06-15"), purchasePrice: GHS(900_000),
      insuranceProvider: "SIC Insurance", insurancePolicyNo: "SIC-H-90231", insuranceRenewalDate: addDays(today, 140),
      notes: "Main house plus boys' quarters at the back.",
    },
  });
  const shops = await db.property.create({
    data: {
      organizationId: org.id, name: "Spintex Road Shops", address: "Spintex Road, near Coca-Cola roundabout", city: "Tema", region: "Greater Accra", gpsAddress: "GT-118-2231",
      type: "COMMERCIAL", plannedUnits: 4, size: 380, yearBuilt: 2019, purchaseDate: new Date("2019-11-01"), purchasePrice: GHS(1_100_000),
      insuranceProvider: "Hollard Ghana", insurancePolicyNo: "HG-C-77103", insuranceRenewalDate: addDays(today, 200),
    },
  });
  await db.propertyAssignment.createMany({
    data: [palm, osu].map((p) => ({ organizationId: org.id, userId: caretaker.id, propertyId: p.id })),
  });

  const mkUnits = (propertyId: string, rows: [string, string, number, number, number][]) =>
    Promise.all(rows.map(([unitNumber, description, bedrooms, bathrooms, rent]) =>
      db.unit.create({ data: { organizationId: org.id, propertyId, unitNumber, description, bedrooms, bathrooms, rentAmount: GHS(rent) } })));
  const [a1, a2, a3, a4, a5, a6] = await mkUnits(palm.id, [
    ["A1", "Ground floor, 2 bedroom", 2, 2, 3500],
    ["A2", "Ground floor, 2 bedroom", 2, 2, 3500],
    ["A3", "Ground floor, 1 bedroom", 1, 1, 2500],
    ["B1", "First floor, 3 bedroom", 3, 2, 4500],
    ["B2", "First floor, 2 bedroom", 2, 2, 3800],
    ["B3", "First floor, 1 bedroom", 1, 1, 2600],
  ]);
  const [main, bq] = await mkUnits(osu.id, [
    ["Main", "4 bedroom main house with garden", 4, 3, 9000],
    ["BQ", "Boys' quarters, chamber and hall", 1, 1, 1500],
  ]);
  const [s1, s2, s3, s4] = await mkUnits(shops.id, [
    ["Shop 1", "Corner shop, 40 sqm", 0, 1, 3000],
    ["Shop 2", "30 sqm", 0, 0, 2200],
    ["Shop 3", "30 sqm", 0, 0, 2200],
    ["Shop 4", "60 sqm with store room", 0, 1, 4000],
  ]);
  void a6; // left vacant
  void s3; // left vacant

  await db.utilityAccount.createMany({
    data: [
      { organizationId: org.id, propertyId: palm.id, utility: "ELECTRICITY", provider: "ECG", accountNumber: "ECG-0034-55120", meterNumber: "P-998812", notes: "Common areas and borehole pump" },
      { organizationId: org.id, propertyId: palm.id, utility: "WATER", provider: "Ghana Water", accountNumber: "GWL-77810-2" },
      { organizationId: org.id, propertyId: osu.id, utility: "ELECTRICITY", provider: "ECG", accountNumber: "ECG-0011-90821", meterNumber: "P-110273" },
      { organizationId: org.id, propertyId: osu.id, utility: "PROPERTY_RATE", provider: "Korle Klottey Municipal", accountNumber: "KoKMA-OSU-4411" },
      { organizationId: org.id, propertyId: shops.id, utility: "WASTE", provider: "Zoomlion", accountNumber: "ZL-SP-2210" },
    ],
  });

  // ---------------------------------------------------------------- tenants
  const tenantRows = [
    { fullName: "Akosua Owusu", phone: "0244123456", email: "akosua.owusu@example.com", idType: "GHANA_CARD", idNumber: "GHA-712345678-1", occupation: "Nurse", employer: "Korle Bu Teaching Hospital", emergencyName: "Kofi Owusu", emergencyPhone: "0209876543", emergencyRelation: "Brother" },
    { fullName: "Emmanuel Tetteh", phone: "0277334455", email: "e.tetteh@example.com", idType: "GHANA_CARD", idNumber: "GHA-723456789-2", occupation: "Software developer", employer: "Self-employed" },
    { fullName: "Grace Addo", phone: "0501122334", idType: "VOTER_ID", idNumber: "VID-33221144", occupation: "Trader", emergencyName: "Mercy Addo", emergencyPhone: "0244332211", emergencyRelation: "Sister" },
    { fullName: "Daniel & Efua Ofori", phone: "0249988776", email: "ofori.family@example.com", idType: "PASSPORT", idNumber: "G1234567", occupation: "Banker", employer: "GCB Bank" },
    { fullName: "Samuel Quaye", phone: "0265544332", idType: "GHANA_CARD", idNumber: "GHA-734567890-3", occupation: "Teacher", employer: "Ghana Education Service" },
    { fullName: "Linda Agyeman", phone: "0203344556", email: "linda.agyeman@example.com", idType: "GHANA_CARD", idNumber: "GHA-745678901-4", occupation: "Accountant" },
    { fullName: "Mr Frimpong (Frimps Pharmacy)", phone: "0242233445", email: "frimpspharmacy@example.com", occupation: "Pharmacy", notes: "Business tenant. Invoices to Frimps Pharmacy Ltd." },
    { fullName: "Adwoa Darko (Darko Hair Salon)", phone: "0546677889", occupation: "Hair salon" },
    { fullName: "Kojo Antwi (Antwi Electricals)", phone: "0571239876", email: "antwi.electricals@example.com", occupation: "Electrical shop" },
    { fullName: "Nana Yaa Sarpong", phone: "0248765432", email: "nanayaa@example.com", occupation: "Civil servant", notes: "Former tenant of A3. Moved to Kumasi." },
  ];
  const t = await Promise.all(tenantRows.map((r) => db.tenant.create({ data: { organizationId: org.id, ...r } })));
  const [akosua, emmanuel, grace, ofori, samuel, linda, frimpong, adwoa, kojo, nanaYaa] = t;

  // ---------------------------------------------------------------- leases
  type LeaseSpec = { unit: { id: string }; tenant: { id: string }; start: Date; end: Date | null; rent: number; frequency: string; deposit?: number; pay: "all" | "behind" | "partial" | "ahead"; notes?: string };
  const m = (n: number) => startOfMonth(addMonths(today, n));
  const specs: LeaseSpec[] = [
    { unit: a1, tenant: akosua, start: m(-10), end: addDays(m(14), -1), rent: 3500, frequency: "MONTHLY", deposit: 7000, pay: "all" },
    { unit: a2, tenant: emmanuel, start: m(-15), end: addDays(m(1), 0), rent: 3500, frequency: "MONTHLY", deposit: 7000, pay: "all", notes: "Lease ends soon: tenant has asked about renewing." },
    { unit: a3, tenant: grace, start: m(-5), end: addDays(m(7), -1), rent: 2500, frequency: "MONTHLY", deposit: 5000, pay: "behind", notes: "Has fallen behind; promised to clear arrears by month end." },
    { unit: a4, tenant: ofori, start: m(-8), end: addDays(m(16), -1), rent: 54000, frequency: "ANNUAL", deposit: 9000, pay: "all", notes: "Paid one year in advance." },
    { unit: a5, tenant: samuel, start: m(-3), end: addDays(m(9), -1), rent: 3800, frequency: "MONTHLY", deposit: 7600, pay: "partial" },
    { unit: main, tenant: linda, start: m(-20), end: addDays(m(4), -1), rent: 27000, frequency: "QUARTERLY", deposit: 18000, pay: "all" },
    { unit: s1, tenant: frimpong, start: m(-30), end: addDays(m(6), -1), rent: 18000, frequency: "SEMI_ANNUAL", deposit: 6000, pay: "all" },
    { unit: s2, tenant: adwoa, start: m(-6), end: addDays(m(6), -1), rent: 2200, frequency: "MONTHLY", pay: "ahead" },
    { unit: s4, tenant: kojo, start: m(1), end: addDays(m(25), -1), rent: 4000, frequency: "MONTHLY", deposit: 8000, pay: "all", notes: "Signed; moves in at the start of next month." },
  ];

  const receiptFor = (() => { let n = 0; return () => `RCT-${String(++n).padStart(5, "0")}`; })();
  const methods = ["MOBILE_MONEY", "MOBILE_MONEY", "BANK_TRANSFER", "CASH"];
  const payLease = async (leaseId: string, mode: LeaseSpec["pay"]) => {
    const charges = await db.charge.findMany({ where: { leaseId, dueDate: { lte: today } }, orderBy: { dueDate: "asc" } });
    for (const [i, c] of charges.entries()) {
      if (mode === "behind" && i >= charges.length - 2) break; // last two periods unpaid
      let amount = c.amount;
      if (mode === "partial" && i === charges.length - 1) amount = Math.round(c.amount / 2);
      const paidAt = addDays(c.dueDate, Math.floor(rand() * 6) - 2);
      await recordPayment(db, org.id, { leaseId, amount, paidAt: paidAt > today ? today : paidAt, method: pick(methods), reference: rand() > 0.4 ? `MM${Math.floor(rand() * 1e8)}` : null, recordedById: pick([owner.id, manager.id]), receiptNo: receiptFor() }, today);
    }
    if (mode === "ahead") {
      await recordPayment(db, org.id, { leaseId, amount: GHS(2200), paidAt: today, method: "MOBILE_MONEY", notes: "Paid next month in advance", recordedById: manager.id, receiptNo: receiptFor() }, today);
    }
  };

  for (const s of specs) {
    const lease = await createLeaseRecord(db, org.id, { unitId: s.unit.id, tenantId: s.tenant.id, startDate: s.start, endDate: s.end, rentAmount: GHS(s.rent), frequency: s.frequency, depositAmount: s.deposit ? GHS(s.deposit) : 0, notes: s.notes ?? null }, today);
    if (s.start <= today) await payLease(lease.id, s.pay);
  }

  // A former tenant whose lease ended early (move-out), so history and reports show a past lease.
  const past = await createLeaseRecord(db, org.id, { unitId: a6.id, tenantId: nanaYaa.id, startDate: m(-18), endDate: addDays(m(-6), -1), rentAmount: GHS(2400), frequency: "MONTHLY", depositAmount: GHS(4800) }, addDays(m(-18), 1));
  await payLease(past.id, "all");
  await terminateLeaseRecord(db, past.id, addDays(m(-7), 14), "Relocated to Kumasi for work", today);
  await db.lease.update({ where: { id: past.id }, data: { depositStatus: "REFUNDED", depositRefunded: GHS(4300), notes: "GHS 500 kept for repainting." } });
  await db.unit.update({ where: { id: a6.id }, data: { status: "VACANT" } });
  await db.tenant.update({ where: { id: nanaYaa.id }, data: { archived: true } });

  // The organisation's receipt counter continues after the seeded receipts.
  await prisma.organization.update({ where: { id: org.id }, data: { nextReceiptNo: (await db.payment.count()) + 1, receiptPrefix: "RCT" } });

  // ---------------------------------------------------------------- contractors
  const contractorRows = [
    { name: "Kwesi Appiah", company: "Appiah Plumbing Works", trade: "Plumbing", phone: "0244556677", email: "appiah.plumbing@example.com" },
    { name: "Ibrahim Mohammed", company: "Bright Spark Electricals", trade: "Electrical", phone: "0207788990" },
    { name: "Peter Asamoah", company: "Asamoah Roofing & Steel", trade: "Roofing", phone: "0541234567", notes: "Also does gutters and burglar proofing." },
    { name: "Comfort Larbi", company: "Clean Sweep Services", trade: "Cleaning", phone: "0269988771" },
  ];
  const [plumber, electrician, roofer] = await Promise.all(contractorRows.map((r) => db.contractor.create({ data: { organizationId: org.id, ...r } })));

  // ---------------------------------------------------------------- maintenance
  const cats = Object.fromEntries((await db.defectCategory.findMany()).map((c) => [c.name, c.id]));
  const step = (jobId: string, from: string | null, to: string, at: Date, note: string, userId = manager.id) =>
    db.maintenanceUpdate.create({ data: { organizationId: org.id, jobId, userId, fromStatus: from, toStatus: to, note, createdAt: at } });

  // 1. Completed plumbing repair (cost flows into expenses automatically)
  const j1 = await createJob(db, org.id, { propertyId: palm.id, unitId: a1.id, categoryId: cats["Plumbing"], title: "Kitchen sink leaking under cabinet", description: "Water pooling under the kitchen sink. Cabinet base board getting soft.", defectType: "Leaking pipe", location: "Kitchen", urgency: "HIGH", reportedByName: "Akosua Owusu", reportedAt: addDays(today, -40), contractorId: plumber.id, estimatedCost: GHS(450) }, caretaker.id);
  await db.maintenanceJob.update({ where: { id: j1.id }, data: { status: "CLOSED", quotedCost: GHS(500), actualCost: GHS(480), approvedAt: addDays(today, -38), startedAt: addDays(today, -37), completedAt: addDays(today, -36), closedAt: addDays(today, -35), contractorRating: 5, ratingNotes: "Quick and tidy.", resolutionNotes: "Replaced waste trap and flexible connector; resealed sink." } });
  await step(j1.id, "REPORTED", "QUOTED", addDays(today, -39), "Quote received: GHS 500");
  await step(j1.id, "QUOTED", "APPROVED", addDays(today, -38), "Approved by owner", owner.id);
  await step(j1.id, "APPROVED", "IN_PROGRESS", addDays(today, -37), "Plumber on site");
  await step(j1.id, "IN_PROGRESS", "COMPLETED", addDays(today, -36), "Leak fixed; tested for 30 minutes");
  await step(j1.id, "COMPLETED", "CLOSED", addDays(today, -35), "Tenant confirmed", caretaker.id);
  await syncJobExpense(db, org.id, j1.id);

  // 2. Roof leak in progress
  const j2 = await createJob(db, org.id, { propertyId: palm.id, unitId: a4.id, categoryId: cats["Roofing"], title: "Ceiling stain in master bedroom after rain", description: "Brown stain spreading on ceiling board. Likely roof sheet or flashing leak above B1.", defectType: "Leak", location: "Master bedroom ceiling", urgency: "HIGH", reportedByName: "Efua Ofori", reportedAt: addDays(today, -9), contractorId: roofer.id, estimatedCost: GHS(2500), dueDate: addDays(today, 5) }, manager.id);
  await db.maintenanceJob.update({ where: { id: j2.id }, data: { status: "IN_PROGRESS", quotedCost: GHS(2800), approvedAt: addDays(today, -6), startedAt: addDays(today, -2) } });
  await step(j2.id, "REPORTED", "ASSESSED", addDays(today, -8), "Two rusted sheets and failed flashing at parapet", caretaker.id);
  await step(j2.id, "ASSESSED", "QUOTED", addDays(today, -7), "Quote GHS 2,800 incl. ceiling board");
  await step(j2.id, "QUOTED", "APPROVED", addDays(today, -6), "Approved", owner.id);
  await step(j2.id, "APPROVED", "IN_PROGRESS", addDays(today, -2), "Roofer started; waiting on ceiling boards");

  // 3. Emergency: no power at shop
  await createJob(db, org.id, { propertyId: shops.id, unitId: s1.id, categoryId: cats["Electrical"], title: "No power to pharmacy fridge circuit", description: "Breaker trips immediately when reset. Vaccines in fridge, urgent.", defectType: "Tripping breaker", urgency: "EMERGENCY", reportedByName: "Mr Frimpong", reportedAt: addDays(today, 0), contractorId: electrician.id, dueDate: today }, manager.id);

  // 4. Quoted, awaiting approval
  const j4 = await createJob(db, org.id, { propertyId: osu.id, unitId: main.id, categoryId: cats["Structural"], title: "Crack in fence wall near gate", description: "Diagonal crack about 1.5 m long, 5 mm wide. Wall leaning slightly outwards.", defectType: "Wall crack (structural)", location: "Front fence wall", urgency: "MEDIUM", reportedByName: "Yaw Mensah", reportedById: caretaker.id, reportedAt: addDays(today, -15), estimatedCost: GHS(6000) }, caretaker.id);
  await db.maintenanceJob.update({ where: { id: j4.id }, data: { status: "QUOTED", quotedCost: GHS(7200) } });
  await step(j4.id, "REPORTED", "ASSESSED", addDays(today, -12), "Engineer inspected: needs partial rebuild with new footing", owner.id);
  await step(j4.id, "ASSESSED", "QUOTED", addDays(today, -5), "Quote GHS 7,200 from mason");

  // 5. New report, not yet looked at
  await createJob(db, org.id, { propertyId: palm.id, unitId: a3.id, categoryId: cats["Windows & doors"], title: "Front door lock stiff", description: "Key hard to turn, sometimes does not lock.", defectType: "Faulty lock", urgency: "LOW", reportedByName: "Grace Addo", reportedAt: addDays(today, -2) }, caretaker.id);

  // 6. Earlier completed electrical job (shows in repair history and expenses)
  const j6 = await createJob(db, org.id, { propertyId: osu.id, unitId: bq.id, categoryId: cats["Electrical"], title: "Replace faulty sockets in BQ", description: "Two sockets sparking.", urgency: "HIGH", reportedAt: addDays(today, -120), contractorId: electrician.id }, manager.id);
  await db.maintenanceJob.update({ where: { id: j6.id }, data: { status: "COMPLETED", actualCost: GHS(650), completedAt: addDays(today, -116), contractorRating: 4 } });
  await step(j6.id, "REPORTED", "COMPLETED", addDays(today, -116), "Replaced 2 sockets and one breaker");
  await syncJobExpense(db, org.id, j6.id);

  // ---------------------------------------------------------------- inspections
  const survey = await db.inspectionTemplate.findFirstOrThrow({ where: { name: "Full property condition survey" }, include: { items: { orderBy: { sortOrder: "asc" } } } });
  const roofTpl = await db.inspectionTemplate.findFirstOrThrow({ where: { name: "Roof check (preventive)" } });
  const elecTpl = await db.inspectionTemplate.findFirstOrThrow({ where: { name: "Electrical safety check (preventive)" } });
  const done = await db.inspection.create({
    data: {
      organizationId: org.id, propertyId: palm.id, templateId: survey.id, title: "Annual condition survey: Palm Court", inspectorId: owner.id, inspectorName: "Ama Asante",
      inspectedAt: addDays(today, -60), status: "COMPLETED", overallRating: "FAIR", summary: "Building generally sound. Roof sheets above block B need attention before the rains. Repaint external walls next year.",
    },
  });
  const ratings = ["GOOD", "GOOD", "GOOD", "FAIR", "GOOD", "POOR", "GOOD", "FAIR"];
  await db.inspectionItem.createMany({
    data: survey.items.map((it, i) => {
      const rating = ratings[i % ratings.length];
      return { organizationId: org.id, inspectionId: done.id, section: it.section, label: it.label, categoryId: it.categoryId, sortOrder: it.sortOrder, rating, repairNeeded: rating === "POOR", notes: rating === "POOR" ? "Needs repair" : rating === "FAIR" ? "Monitor" : null, estimatedCost: rating === "POOR" ? GHS(1500) : null };
    }),
  });
  await db.inspection.create({ data: { organizationId: org.id, propertyId: shops.id, templateId: survey.id, title: "Condition survey: Spintex Road Shops", inspectorId: manager.id, scheduledFor: addDays(today, 6), status: "SCHEDULED" } });
  await db.inspection.create({ data: { organizationId: org.id, propertyId: palm.id, unitId: a6.id, title: "Move-out check: B3", inspectorId: caretaker.id, inspectedAt: addDays(m(-7), 15), status: "COMPLETED", overallRating: "GOOD", summary: "Unit clean. Minor paint touch-ups in living room." } });

  // ---------------------------------------------------------------- preventive maintenance
  await db.preventiveSchedule.createMany({
    data: [
      { organizationId: org.id, propertyId: palm.id, categoryId: cats["Roofing"], templateId: roofTpl.id, title: "Roof and gutter check before rainy season", kind: "INSPECTION", intervalMonths: 6, nextDueDate: addDays(today, 10), leadDays: 14, assignedUserId: caretaker.id },
      { organizationId: org.id, propertyId: palm.id, categoryId: cats["Plumbing"], title: "Clean and disinfect water tank", description: "Drain polytank, scrub, rinse, chlorinate.", kind: "TASK", intervalMonths: 6, nextDueDate: addDays(today, 45), leadDays: 10, assignedUserId: caretaker.id },
      { organizationId: org.id, propertyId: osu.id, categoryId: cats["Electrical"], templateId: elecTpl.id, title: "Annual electrical safety check", kind: "INSPECTION", intervalMonths: 12, nextDueDate: addDays(today, 90), leadDays: 21 },
      { organizationId: org.id, propertyId: shops.id, categoryId: cats["Fire & safety"], title: "Service fire extinguishers", kind: "TASK", intervalMonths: 12, nextDueDate: addDays(today, 30), leadDays: 14 },
      { organizationId: org.id, propertyId: osu.id, categoryId: cats["Drainage"], title: "Empty septic tank", kind: "TASK", intervalMonths: 12, nextDueDate: addDays(today, 150), leadDays: 21 },
    ],
  });

  // ---------------------------------------------------------------- expenses (12 months)
  const exp: { propertyId: string; category: string; description: string; amount: number; date: Date; vendor?: string; paymentMethod?: string }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = addDays(m(-i), 4);
    if (d > today) continue;
    exp.push({ propertyId: palm.id, category: "UTILITY", description: "ECG prepaid: common areas and pump", amount: GHS(350 + Math.round(rand() * 150)), date: d, vendor: "ECG", paymentMethod: "MOBILE_MONEY" });
    exp.push({ propertyId: palm.id, category: "SECURITY", description: "Night watchman wages", amount: GHS(1200), date: addDays(d, 24), vendor: "Alhaji Musah", paymentMethod: "CASH" });
    exp.push({ propertyId: palm.id, category: "CLEANING", description: "Common area cleaning", amount: GHS(400), date: addDays(d, 10), vendor: "Clean Sweep Services", paymentMethod: "MOBILE_MONEY" });
    exp.push({ propertyId: shops.id, category: "CLEANING", description: "Waste collection", amount: GHS(150), date: addDays(d, 2), vendor: "Zoomlion", paymentMethod: "MOBILE_MONEY" });
    exp.push({ propertyId: osu.id, category: "MANAGEMENT", description: "Gardener", amount: GHS(300), date: addDays(d, 20), paymentMethod: "CASH" });
  }
  exp.push(
    { propertyId: palm.id, category: "INSURANCE", description: "Building insurance premium", amount: GHS(4800), date: addDays(today, -340), vendor: "Enterprise Insurance", paymentMethod: "BANK_TRANSFER" },
    { propertyId: osu.id, category: "TAX", description: "Property rate", amount: GHS(1850), date: addDays(today, -200), vendor: "Korle Klottey Municipal", paymentMethod: "BANK_TRANSFER" },
    { propertyId: palm.id, category: "TAX", description: "Property rate", amount: GHS(2600), date: addDays(today, -190), vendor: "Accra Metropolitan Assembly", paymentMethod: "BANK_TRANSFER" },
    { propertyId: shops.id, category: "TAX", description: "Business operating permit", amount: GHS(900), date: addDays(today, -150), vendor: "Tema West Municipal", paymentMethod: "BANK_TRANSFER" },
    { propertyId: palm.id, category: "REPAIR", description: "Repaint unit B3 after move-out", amount: GHS(1100), date: addDays(m(-6), 3), vendor: "Kofi Painter", paymentMethod: "CASH" },
    { propertyId: osu.id, category: "LEGAL", description: "Tenancy agreement review", amount: GHS(800), date: addDays(today, -100), vendor: "Mensah & Co. Solicitors", paymentMethod: "BANK_TRANSFER" },
  );
  await db.expense.createMany({ data: exp.map((e) => ({ organizationId: org.id, ...e })) });

  // ---------------------------------------------------------------- run today's jobs
  // Marks lease statuses, creates the due preventive items and the in-app reminders.
  await prisma.organization.update({ where: { id: org.id }, data: { lastDailyRunAt: null } });
  const res = await runDailyJobs(org.id);

  const counts = {
    properties: await db.property.count(), units: await db.unit.count(), tenants: await db.tenant.count(), leases: await db.lease.count(),
    payments: await db.payment.count(), jobs: await db.maintenanceJob.count(), inspections: await db.inspection.count(), expenses: await db.expense.count(), contractors: await db.contractor.count(),
  };
  console.log("Seeded demo organisation:", counts, res.errors.length ? { errors: res.errors } : "");
  console.log(`Sign in with owner@demo.local, manager@demo.local or caretaker@demo.local, password ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
