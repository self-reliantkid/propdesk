import { beforeEach, describe, expect, it } from "vitest";
import { canMoveTo, contractorPerformance, findingUrgency, overallCondition, prioritisedRepairs } from "@/lib/domain/maintenance";
import { scopedDb } from "@/lib/db";
import { createJob, syncJobExpense } from "@/lib/services/maintenance";
import { generatePreventiveTasks } from "@/lib/services/preventive";
import { makeOrg, resetDb } from "./helpers";

const d = (s: string) => new Date(s + "T00:00:00.000Z");

describe("maintenance rules", () => {
  it("enforces the status workflow", () => {
    expect(canMoveTo("REPORTED", "ASSESSED")).toBe(true);
    expect(canMoveTo("QUOTED", "APPROVED")).toBe(true);
    expect(canMoveTo("CLOSED", "APPROVED")).toBe(false);
    expect(canMoveTo("COMPLETED", "CLOSED")).toBe(true);
  });

  it("escalates structural and electrical findings", () => {
    expect(findingUrgency("CRITICAL", "Structural")).toBe("EMERGENCY");
    expect(findingUrgency("CRITICAL", "Painting & finishes")).toBe("HIGH");
    expect(findingUrgency("POOR", "Electrical")).toBe("HIGH");
    expect(findingUrgency("GOOD", "Roofing")).toBeNull();
  });

  it("builds a prioritised repair list, most urgent first", () => {
    const list = prioritisedRepairs([
      { id: "1", label: "Paint", section: "Finishes", rating: "POOR", repairNeeded: false, category: "Painting & finishes", estimatedCost: 100 },
      { id: "2", label: "Crack", section: "Structure", rating: "CRITICAL", repairNeeded: true, category: "Structural", estimatedCost: 5000 },
      { id: "3", label: "Tap", section: "Plumbing", rating: "GOOD", repairNeeded: false, category: "Plumbing" },
      { id: "4", label: "Door", section: "Openings", rating: "FAIR", repairNeeded: true, category: "Windows & doors" },
    ]);
    expect(list.map((x) => x.id)).toEqual(["2", "1", "4"]);
    expect(list[0].urgency).toBe("EMERGENCY");
  });

  it("works out overall condition", () => {
    expect(overallCondition(["GOOD", "GOOD", "NA"])).toBe("GOOD");
    expect(overallCondition(["GOOD", "FAIR", "FAIR"])).toBe("FAIR");
    expect(overallCondition(["GOOD", "GOOD", "GOOD", "POOR"])).toBe("FAIR");
    expect(overallCondition(["POOR", "POOR", "FAIR"])).toBe("POOR");
    expect(overallCondition(["GOOD", "CRITICAL"])).toBe("CRITICAL");
    expect(overallCondition([null, "NA"])).toBeNull();
  });

  it("computes contractor performance", () => {
    const p = contractorPerformance([
      { status: "COMPLETED", quotedCost: 1000, actualCost: 1100, contractorRating: 4 },
      { status: "CLOSED", quotedCost: 2000, actualCost: 2000, contractorRating: 5 },
      { status: "IN_PROGRESS", quotedCost: 500, actualCost: null, contractorRating: null },
    ]);
    expect(p.jobsDone).toBe(2);
    expect(p.jobsOpen).toBe(1);
    expect(p.totalSpent).toBe(3100);
    expect(p.costVsQuote).toBeCloseTo(3100 / 3000);
    expect(p.avgRating).toBe(4.5);
  });
});

describe("maintenance services", () => {
  beforeEach(resetDb);

  async function setup() {
    const { org } = await makeOrg();
    const db = scopedDb(org.id);
    const property = await db.property.create({ data: { organizationId: org.id, name: "P", address: "A", type: "HOUSE" } });
    return { org, db, property };
  }

  it("gives jobs sequential references and links completed repairs to expenses", async () => {
    const { org, db, property } = await setup();
    const j1 = await createJob(db, org.id, { propertyId: property.id, title: "Leak", description: "x", urgency: "HIGH" });
    const j2 = await createJob(db, org.id, { propertyId: property.id, title: "Socket", description: "y", urgency: "LOW" });
    expect([j1.reference, j2.reference]).toEqual(["MJ-0001", "MJ-0002"]);

    await db.maintenanceJob.update({ where: { id: j1.id }, data: { status: "COMPLETED", actualCost: 45000, completedAt: d("2026-11-20") } });
    const e = await syncJobExpense(db, org.id, j1.id);
    expect(e?.amount).toBe(45000);
    expect(e?.category).toBe("REPAIR");
    // cost change updates the same expense
    await db.maintenanceJob.update({ where: { id: j1.id }, data: { actualCost: 50000 } });
    await syncJobExpense(db, org.id, j1.id);
    expect(await db.expense.count()).toBe(1);
    expect((await db.expense.findFirstOrThrow()).amount).toBe(50000);
    // reopening removes it
    await db.maintenanceJob.update({ where: { id: j1.id }, data: { status: "IN_PROGRESS" } });
    await syncJobExpense(db, org.id, j1.id);
    expect(await db.expense.count()).toBe(0);
  });

  it("generates preventive tasks once per due date and advances the schedule", async () => {
    const { org, db, property } = await setup();
    await db.preventiveSchedule.create({
      data: { organizationId: org.id, propertyId: property.id, title: "Roof check", kind: "TASK", intervalMonths: 6, nextDueDate: d("2026-12-01"), leadDays: 14 },
    });
    expect(await generatePreventiveTasks(db, org.id, d("2026-11-10"))).toHaveLength(0); // too early
    const made = await generatePreventiveTasks(db, org.id, d("2026-11-20"));
    expect(made).toHaveLength(1);
    expect(await generatePreventiveTasks(db, org.id, d("2026-11-21"))).toHaveLength(0); // idempotent
    const s = await db.preventiveSchedule.findFirstOrThrow();
    expect(s.nextDueDate.toISOString().slice(0, 10)).toBe("2027-06-01");
    const job = await db.maintenanceJob.findFirstOrThrow();
    expect(job.source).toBe("PREVENTIVE");
    expect(job.dueDate?.toISOString().slice(0, 10)).toBe("2026-12-01");
  });
});
