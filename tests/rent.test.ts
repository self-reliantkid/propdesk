import { describe, expect, it } from "vitest";
import { buildLedger, classifyPayment, leaseStatusOn, periodAmount, rentPeriods, summarizeBalance } from "@/lib/domain/rent";
import { addMonths, utcDate } from "@/lib/dates";

const d = (s: string) => new Date(s + "T00:00:00.000Z");

describe("rent schedule", () => {
  it("creates one charge per month due on the period start", () => {
    const p = rentPeriods({ startDate: d("2026-01-15"), endDate: null, rentAmount: 100000, frequency: "MONTHLY" }, d("2026-04-14"));
    expect(p.map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual(["2026-01-15", "2026-02-15", "2026-03-15"]);
    expect(p.every((x) => x.amount === 100000)).toBe(true);
    expect(p[0].periodEnd.toISOString().slice(0, 10)).toBe("2026-02-14");
  });

  it("includes a charge due exactly on the 'through' date", () => {
    const p = rentPeriods({ startDate: d("2026-01-15"), endDate: null, rentAmount: 1, frequency: "MONTHLY" }, d("2026-02-15"));
    expect(p).toHaveLength(2);
  });

  it("multiplies monthly rent for quarterly, half-yearly and yearly payments", () => {
    expect(periodAmount(100000, "QUARTERLY")).toBe(300000);
    expect(periodAmount(100000, "SEMI_ANNUAL")).toBe(600000);
    expect(periodAmount(100000, "ANNUAL")).toBe(1200000);
    expect(periodAmount(25000, "WEEKLY")).toBe(25000);
    const yearly = rentPeriods({ startDate: d("2025-03-01"), endDate: null, rentAmount: 80000, frequency: "ANNUAL" }, d("2026-11-25"));
    expect(yearly.map((x) => [x.dueDate.toISOString().slice(0, 10), x.amount])).toEqual([
      ["2025-03-01", 960000],
      ["2026-03-01", 960000],
    ]);
  });

  it("handles month-end start dates without drifting (31 Jan → 28 Feb → 31 Mar)", () => {
    const p = rentPeriods({ startDate: d("2026-01-31"), endDate: null, rentAmount: 1, frequency: "MONTHLY" }, d("2026-04-30"));
    expect(p.map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("leap year: 29 Feb anchors correctly", () => {
    expect(addMonths(utcDate(2028, 1, 29), 12).toISOString().slice(0, 10)).toBe("2029-02-28");
  });

  it("weekly leases charge every 7 days", () => {
    const p = rentPeriods({ startDate: d("2026-11-02"), endDate: null, rentAmount: 5000, frequency: "WEEKLY" }, d("2026-11-25"));
    expect(p.map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
  });

  it("stops at the end date and pro-rates a part period", () => {
    const p = rentPeriods({ startDate: d("2026-01-01"), endDate: d("2026-03-15"), rentAmount: 310000, frequency: "MONTHLY" }, d("2026-12-31"));
    expect(p).toHaveLength(3);
    // March: 15 of 31 days
    expect(p[2].amount).toBe(Math.round((310000 * 15) / 31));
    expect(p[2].periodEnd.toISOString().slice(0, 10)).toBe("2026-03-15");
  });

  it("does not charge for periods starting after the end date", () => {
    const p = rentPeriods({ startDate: d("2026-01-01"), endDate: d("2026-12-31"), rentAmount: 1, frequency: "MONTHLY" }, d("2030-01-01"));
    expect(p).toHaveLength(12);
  });
});

describe("balances", () => {
  const charges = [
    { dueDate: d("2026-09-01"), amount: 100000 },
    { dueDate: d("2026-10-01"), amount: 100000 },
    { dueDate: d("2026-11-01"), amount: 100000 },
    { dueDate: d("2026-12-01"), amount: 100000 }, // future
  ];

  it("fully paid tenant has zero balance and is not overdue", () => {
    const s = summarizeBalance(charges, [{ paidAt: d("2026-11-01"), amount: 300000 }], d("2026-11-25"));
    expect(s.balance).toBe(0);
    expect(s.overdueAmount).toBe(0);
    expect(s.daysOverdue).toBe(0);
    expect(s.nextDue).toEqual({ dueDate: d("2026-12-01"), amount: 100000 });
  });

  it("partial payment: allocates oldest first and reports days overdue from oldest unpaid charge", () => {
    const s = summarizeBalance(charges, [{ paidAt: d("2026-09-05"), amount: 150000 }], d("2026-11-25"));
    expect(s.balance).toBe(150000);
    expect(s.overdueAmount).toBe(150000);
    expect(s.oldestUnpaidDue).toEqual(d("2026-10-01"));
    expect(s.daysOverdue).toBe(55);
  });

  it("advance payment creates credit that covers future charges", () => {
    const s = summarizeBalance(charges, [{ paidAt: d("2026-09-01"), amount: 500000 }], d("2026-11-25"));
    expect(s.balance).toBe(-200000);
    expect(s.credit).toBe(200000);
    expect(s.overdueAmount).toBe(0);
    expect(s.nextDue).toBeNull();
  });

  it("voided payments are ignored", () => {
    const s = summarizeBalance(charges, [{ paidAt: d("2026-09-01"), amount: 300000, voided: true }], d("2026-11-25"));
    expect(s.totalPaid).toBe(0);
    expect(s.balance).toBe(300000);
  });

  it("a charge due today is owed but not yet overdue", () => {
    const s = summarizeBalance([{ dueDate: d("2026-11-25"), amount: 1000 }], [], d("2026-11-25"));
    expect(s.balance).toBe(1000);
    expect(s.overdueAmount).toBe(0);
    expect(s.daysOverdue).toBe(0);
  });

  it("ledger shows a running balance", () => {
    const l = buildLedger(charges.slice(0, 2), [{ paidAt: d("2026-09-10"), amount: 60000, receiptNo: "R1" }]);
    expect(l.map((e) => e.balance)).toEqual([100000, 40000, 140000]);
    expect(l[1].ref).toBe("R1");
  });

  it("classifies payments as full, partial or advance", () => {
    expect(classifyPayment(100, 100)).toBe("FULL");
    expect(classifyPayment(50, 100)).toBe("PARTIAL");
    expect(classifyPayment(150, 100)).toBe("ADVANCE");
    expect(classifyPayment(50, 0)).toBe("ADVANCE");
  });
});

describe("lease status", () => {
  it("is upcoming, active or ended depending on dates", () => {
    const base = { startDate: d("2026-01-01"), endDate: d("2026-12-31"), status: "ACTIVE" };
    expect(leaseStatusOn(base, d("2025-12-31"))).toBe("UPCOMING");
    expect(leaseStatusOn(base, d("2026-06-01"))).toBe("ACTIVE");
    expect(leaseStatusOn(base, d("2026-12-31"))).toBe("ACTIVE");
    expect(leaseStatusOn(base, d("2027-01-01"))).toBe("ENDED");
    expect(leaseStatusOn({ ...base, status: "TERMINATED" }, d("2026-06-01"))).toBe("TERMINATED");
  });
});
