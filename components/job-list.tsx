import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import type { Ctx } from "@/lib/session";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Prisma } from "@prisma/client";

export async function JobList({ ctx, where, empty = "No repairs recorded." }: { ctx: Ctx; where: Prisma.MaintenanceJobWhereInput; empty?: string }) {
  const jobs = await ctx.db.maintenanceJob.findMany({ where, include: { unit: { select: { unitNumber: true } }, category: { select: { name: true } } }, orderBy: { reportedAt: "desc" }, take: 200 });
  const costs = ctx.can("maintenance.costs");
  if (!jobs.length) return <p className="text-muted-foreground text-sm">{empty}</p>;
  return (
    <ul className="divide-y rounded-lg border">
      {jobs.map((j) => (
        <li key={j.id}>
          <Link href={`/maintenance/${j.id}`} className="hover:bg-muted/40 flex flex-col gap-1 p-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                <span className="text-muted-foreground font-mono text-xs">{j.reference}</span> {j.title}
              </p>
              <p className="text-muted-foreground text-xs">
                {formatDate(j.reportedAt, ctx.org.dateFormat)}
                {j.unit ? ` · Unit ${j.unit.unitNumber}` : ""}
                {j.category ? ` · ${j.category.name}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge kind="urgency" value={j.urgency} />
              <StatusBadge kind="job" value={j.status} />
              {costs && j.actualCost != null && <span className="text-sm tabular-nums">{formatMoney(j.actualCost, ctx.org.currency)}</span>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
