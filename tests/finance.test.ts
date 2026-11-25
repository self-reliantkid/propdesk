import { describe, expect, it } from "vitest";
import { aggregateFinance, monthsBetween } from "@/lib/services/finance";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("finance aggregation", () => {
  it("lists months across a year boundary", () => {
    expect(monthsBetween(d("2025-11-15"), d("2026-02-01"))).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });

  it("computes income, expenses and profit per property and month", () => {
    const months = monthsBetween(d("2026-01-01"), d("2026-03-31"));
    const r = aggregateFinance(
      [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
      [
        { amount: 100000, paidAt: d("2026-01-05"), propertyId: "a" },
        { amount: 50000, paidAt: d("2026-02-05"), propertyId: "a" },
        { amount: 80000, paidAt: d("2026-02-10"), propertyId: "b" },
        { amount: 99999, paidAt: d("2026-02-10"), propertyId: "zzz" }, // unknown property ignored
      ],
      [
        { amount: 30000, date: d("2026-02-01"), propertyId: "a", category: "REPAIR" },
        { amount: 200000, date: d("2026-03-01"), propertyId: "b", category: "INSURANCE" },
        { amount: 5000, date: d("2026-03-02"), propertyId: "b", category: "REPAIR" },
      ],
      months,
    );
    const a = r.rows.find((x) => x.propertyId === "a")!;
    const b = r.rows.find((x) => x.propertyId === "b")!;
    expect(a).toMatchObject({ income: 150000, expenses: 30000, profit: 120000 });
    expect(b).toMatchObject({ income: 80000, expenses: 205000, profit: -125000 });
    expect(a.months["2026-02"]).toEqual({ income: 50000, expenses: 30000 });
    expect(r.totals).toMatchObject({ income: 230000, expenses: 235000, profit: -5000 });
    expect(r.totals.byCategory).toEqual({ REPAIR: 35000, INSURANCE: 200000 });
    expect(r.totals.months["2026-03"]).toEqual({ income: 0, expenses: 205000 });
  });
});
