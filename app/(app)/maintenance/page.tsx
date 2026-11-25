import Link from "next/link";
import { Plus, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Pagination } from "@/components/pagination";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requirePagePermission, propertyScope } from "@/lib/session";
import { ci, pageOf, sp, type SearchParams } from "@/lib/query";
import { JOB_STATUS, OPEN_JOB_STATUSES, URGENCY } from "@/lib/constants";
import { diffDays, formatDate, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Prisma } from "@prisma/client";

export const metadata = { title: "Repairs" };

export default async function MaintenancePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("maintenance.view");
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const status = sp(params, "status") || "OPEN";
  const urgency = sp(params, "urgency");
  const property = sp(params, "property");
  const category = sp(params, "category");
  const sort = sp(params, "sort") || "urgency";
  const { page, skip, take } = pageOf(params);
  const today = todayIn(ctx.org.timezone);
  const where: Prisma.MaintenanceJobWhereInput = {
    ...propertyScope(ctx),
    ...(status === "OPEN" ? { status: { in: OPEN_JOB_STATUSES } } : status === "ALL" ? {} : { status }),
    ...(urgency ? { urgency } : {}),
    ...(property ? { propertyId: property } : {}),
    ...(category ? { categoryId: category } : {}),
    ...(q ? { OR: [{ title: ci(q) }, { reference: ci(q) }, { description: ci(q) }, { unit: { unitNumber: ci(q) } }] } : {}),
  };
  // Urgency sort: emergency first. Strings sort alphabetically, so map with a CASE-like approach in JS.
  const [jobs, total, properties, categories, counts] = await Promise.all([
    ctx.db.maintenanceJob.findMany({
      where,
      include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } }, category: { select: { name: true } }, contractor: { select: { name: true } }, assignedUser: { select: { name: true } } },
      orderBy: sort === "oldest" ? { reportedAt: "asc" } : { reportedAt: "desc" },
      skip: sort === "urgency" ? 0 : skip,
      take: sort === "urgency" ? 1000 : take,
    }),
    ctx.db.maintenanceJob.count({ where }),
    ctx.db.property.findMany({ where: { archived: false, ...(ctx.propertyIds ? { id: { in: ctx.propertyIds } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.defectCategory.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }),
    ctx.db.maintenanceJob.groupBy({ by: ["urgency"], where: { ...propertyScope(ctx), status: { in: OPEN_JOB_STATUSES } }, _count: true }),
  ]);
  const rank: Record<string, number> = { EMERGENCY: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  const list = sort === "urgency" ? [...jobs].sort((a, b) => rank[a.urgency] - rank[b.urgency] || a.reportedAt.getTime() - b.reportedAt.getTime()).slice(skip, skip + take) : jobs;
  const count = (u: string) => counts.find((c) => c.urgency === u)?._count ?? 0;

  return (
    <>
      <PageHeader
        title="Repairs & maintenance"
        description="Every repair request, who is handling it and what it costs."
        actions={
          ctx.can("maintenance.create") && (
            <Button asChild size="lg">
              <Link href="/maintenance/new">
                <Plus /> Log a repair
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Emergency" value={count("EMERGENCY")} tone={count("EMERGENCY") ? "bad" : "good"} href="/maintenance?urgency=EMERGENCY" />
        <StatCard label="High" value={count("HIGH")} tone={count("HIGH") ? "warn" : "good"} href="/maintenance?urgency=HIGH" />
        <StatCard label="Medium" value={count("MEDIUM")} href="/maintenance?urgency=MEDIUM" />
        <StatCard label="Low" value={count("LOW")} href="/maintenance?urgency=LOW" />
      </div>
      <ListToolbar
        searchPlaceholder="Search title, reference or unit"
        filters={[
          { name: "status", label: "Status", options: [{ value: "OPEN", label: "Open jobs" }, { value: "ALL", label: "All jobs" }, ...JOB_STATUS.list] },
          { name: "urgency", label: "Urgency", options: URGENCY.list },
          { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
          { name: "category", label: "Category", options: categories.map((c) => ({ value: c.id, label: c.name })) },
        ]}
        sorts={[{ value: "urgency", label: "Most urgent" }, { value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }]}
      />
      {list.length === 0 ? (
        <EmptyState icon={Wrench} title={status === "OPEN" && !q ? "No open repairs" : "No repairs found"} description={status === "OPEN" && !q ? "Everything is fixed. Log a repair when something needs attention." : "Try a different search or filter."} />
      ) : (
        <Card className="divide-y py-0">
          {list.map((j) => {
            const age = diffDays(today, j.reportedAt);
            return (
              <Link key={j.id} href={`/maintenance/${j.id}`} className="hover:bg-muted/40 flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    <span className="text-muted-foreground mr-1 font-mono text-xs">{j.reference}</span> {j.title}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {j.property.name}
                    {j.unit ? ` · Unit ${j.unit.unitNumber}` : ""}
                    {j.category ? ` · ${j.category.name}` : ""} · reported {formatDate(j.reportedAt, ctx.org.dateFormat)}
                    {OPEN_JOB_STATUSES.includes(j.status as never) && age > 0 ? ` (${age} days ago)` : ""}
                  </p>
                  {(j.contractor || j.assignedUser) && <p className="text-muted-foreground text-xs">Handled by {[j.contractor?.name, j.assignedUser?.name].filter(Boolean).join(" / ")}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge kind="urgency" value={j.urgency} />
                  <StatusBadge kind="job" value={j.status} />
                  {ctx.can("maintenance.costs") && (j.actualCost ?? j.quotedCost ?? j.estimatedCost) != null && (
                    <span className="text-muted-foreground text-sm tabular-nums">{formatMoney((j.actualCost ?? j.quotedCost ?? j.estimatedCost)!, ctx.org.currency)}</span>
                  )}
                </div>
              </Link>
            );
          })}
        </Card>
      )}
      <Pagination page={page} total={total} params={params} />
    </>
  );
}
