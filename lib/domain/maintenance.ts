// Pure maintenance / inspection rules (unit-tested).
import type { ConditionRating, JobStatus, Urgency } from "../constants";

/** Allowed next statuses. Jobs can always be cancelled while open; closed jobs can be reopened. */
export const STATUS_FLOW: Record<JobStatus, JobStatus[]> = {
  REPORTED: ["ASSESSED", "QUOTED", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
  ASSESSED: ["QUOTED", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
  QUOTED: ["APPROVED", "IN_PROGRESS", "CANCELLED", "ASSESSED"],
  APPROVED: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: ["IN_PROGRESS"],
  CANCELLED: ["REPORTED"],
};

export function canMoveTo(from: string, to: string): boolean {
  return (STATUS_FLOW[from as JobStatus] ?? []).includes(to as JobStatus);
}

const URGENCY_ORDER: Record<Urgency, number> = { EMERGENCY: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
export function urgencyRank(u: string) {
  return URGENCY_ORDER[u as Urgency] ?? 9;
}

/** Suggested urgency for an inspection finding. Structural/electrical/fire defects are escalated. */
export function findingUrgency(rating: string | null, category?: string | null): Urgency | null {
  const critical = ["Structural", "Electrical", "Fire & safety"].includes(category ?? "");
  switch (rating as ConditionRating) {
    case "CRITICAL":
      return critical ? "EMERGENCY" : "HIGH";
    case "POOR":
      return critical ? "HIGH" : "MEDIUM";
    case "FAIR":
      return "LOW";
    default:
      return null;
  }
}

const RATING_SCORE: Record<string, number> = { GOOD: 0, FAIR: 1, POOR: 2, CRITICAL: 3 };

/** Overall condition = worst-rated significant finding, softened when only one item is poor. */
export function overallCondition(ratings: (string | null)[]): ConditionRating | null {
  const scored = ratings.filter((r): r is string => !!r && r in RATING_SCORE).map((r) => RATING_SCORE[r]);
  if (!scored.length) return null;
  const worst = Math.max(...scored);
  const avg = scored.reduce((s, x) => s + x, 0) / scored.length;
  if (worst === 3) return "CRITICAL";
  if (worst === 2 && avg >= 1) return "POOR";
  if (avg >= 0.5 || worst === 2) return "FAIR";
  return "GOOD";
}

export type Finding = { id: string; label: string; section: string; rating: string | null; repairNeeded: boolean; category?: string | null; estimatedCost?: number | null };

/** Prioritised repair list from inspection findings: needs repair or rated poor/critical, most urgent first. */
export function prioritisedRepairs<T extends Finding>(items: T[]): (T & { urgency: Urgency })[] {
  return items
    .filter((i) => i.repairNeeded || i.rating === "POOR" || i.rating === "CRITICAL")
    .map((i) => ({ ...i, urgency: findingUrgency(i.rating, i.category) ?? "LOW" }))
    .sort((a, b) => urgencyRank(a.urgency) - urgencyRank(b.urgency) || (b.estimatedCost ?? 0) - (a.estimatedCost ?? 0));
}

export type JobForPerf = { status: string; quotedCost: number | null; actualCost: number | null; contractorRating: number | null };

/** Contractor performance summary. */
export function contractorPerformance(jobs: JobForPerf[]) {
  const done = jobs.filter((j) => j.status === "COMPLETED" || j.status === "CLOSED");
  const withBoth = done.filter((j) => j.quotedCost && j.actualCost != null);
  const quoted = withBoth.reduce((s, j) => s + (j.quotedCost ?? 0), 0);
  const actual = withBoth.reduce((s, j) => s + (j.actualCost ?? 0), 0);
  const rated = done.filter((j) => j.contractorRating);
  return {
    jobsTotal: jobs.length,
    jobsDone: done.length,
    jobsOpen: jobs.filter((j) => !["COMPLETED", "CLOSED", "CANCELLED"].includes(j.status)).length,
    totalSpent: done.reduce((s, j) => s + (j.actualCost ?? 0), 0),
    avgCost: done.length ? Math.round(done.reduce((s, j) => s + (j.actualCost ?? 0), 0) / done.length) : 0,
    /** actual ÷ quoted. 1.10 = 10% over quote on average. null when no data */
    costVsQuote: quoted ? actual / quoted : null,
    avgRating: rated.length ? rated.reduce((s, j) => s + (j.contractorRating ?? 0), 0) / rated.length : null,
  };
}
