// Property page sections contributed by other modules.
import Link from "next/link";
import { ClipboardCheck, FileDown, Hammer, Plus, Wrench } from "lucide-react";
import type { Ctx } from "@/lib/session";
import { TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { LeaseHistory } from "@/components/lease-history";
import { JobList } from "@/components/job-list";
import { OPEN_JOB_STATUSES } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { endOfYear, startOfYear, todayIn } from "@/lib/dates";
import { financeSummary } from "@/lib/services/finance";
import { EXPENSE_CATEGORIES, labelOf } from "@/lib/constants";

async function MoneyTab({ ctx, propertyId }: { ctx: Ctx; propertyId: string }) {
  const year = todayIn(ctx.org.timezone).getUTCFullYear();
  const cur = ctx.org.currency;
  const [thisYear, lastYear] = await Promise.all([
    financeSummary(ctx.db, startOfYear(year), endOfYear(year), { propertyId }),
    financeSummary(ctx.db, startOfYear(year - 1), endOfYear(year - 1), { propertyId }),
  ]);
  const t = thisYear.totals;
  const cats = Object.entries(t.byCategory).sort((a, b) => b[1] - a[1]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Rent received ${year}`} value={formatMoney(t.income, cur)} />
        <StatCard label={`Expenses ${year}`} value={formatMoney(t.expenses, cur)} />
        <StatCard label={`Profit ${year}`} value={formatMoney(t.profit, cur)} tone={t.profit >= 0 ? "good" : "bad"} />
        <StatCard label={`Profit ${year - 1}`} value={formatMoney(lastYear.totals.profit, cur)} />
      </div>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Expenses by category, {year}</CardTitle>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/expenses?property=${propertyId}&period=year`}>See expenses</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/finances?property=${propertyId}`}>Month by month</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {cats.length === 0 ? (
            <p className="text-muted-foreground text-sm">No expenses recorded this year.</p>
          ) : (
            <ul className="divide-y text-sm">
              {cats.map(([c, v]) => (
                <li key={c} className="flex justify-between py-2">
                  <span>{labelOf(EXPENSE_CATEGORIES, c)}</span>
                  <span className="tabular-nums">{formatMoney(v, cur)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export async function PropertyStats({ ctx, propertyId }: { ctx: Ctx; propertyId: string }) {
  const [open, lifetime] = await Promise.all([
    ctx.db.maintenanceJob.count({ where: { propertyId, status: { in: OPEN_JOB_STATUSES } } }),
    ctx.can("maintenance.costs") ? ctx.db.maintenanceJob.aggregate({ where: { propertyId, status: { in: ["COMPLETED", "CLOSED"] } }, _sum: { actualCost: true }, _count: true }) : null,
  ]);
  return (
    <>
      <StatCard label="Open repairs" value={open} icon={Wrench} tone={open ? "warn" : "good"} href={`/maintenance?property=${propertyId}`} />
      {lifetime && <StatCard label="Lifetime repair cost" value={formatMoney(lifetime._sum.actualCost ?? 0, ctx.org.currency)} sub={`${lifetime._count} repairs completed`} icon={Hammer} />}
    </>
  );
}

export function PropertyExtraTriggers({ ctx }: { ctx: Ctx }) {
  return (
    <>
      {ctx.can("lease.view") && <TabsTrigger value="tenants">Tenants</TabsTrigger>}
      {ctx.can("maintenance.view") && <TabsTrigger value="repairs">Repairs</TabsTrigger>}
      {ctx.can("inspection.view") && <TabsTrigger value="inspections">Inspections</TabsTrigger>}
      {ctx.can("reports.financial") && <TabsTrigger value="money">Money</TabsTrigger>}
    </>
  );
}

export async function PropertyExtraTabs({ ctx, propertyId }: { ctx: Ctx; propertyId: string }) {
  const inspections = ctx.can("inspection.view")
    ? await ctx.db.inspection.findMany({ where: { propertyId }, orderBy: { scheduledFor: "desc" }, include: { unit: { select: { unitNumber: true } } } })
    : [];
  return (
    <>
      {ctx.can("reports.financial") && (
        <TabsContent value="money">
          <MoneyTab ctx={ctx} propertyId={propertyId} />
        </TabsContent>
      )}
      {ctx.can("lease.view") && (
        <TabsContent value="tenants">
          <LeaseHistory ctx={ctx} where={{ unit: { propertyId } }} showUnit />
        </TabsContent>
      )}
      {ctx.can("maintenance.view") && (
        <TabsContent value="repairs">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Repair history</CardTitle>
                <CardDescription>Every repair on this building, newest first.</CardDescription>
              </div>
              {ctx.can("maintenance.create") && (
                <Button asChild size="sm">
                  <Link href={`/maintenance/new?propertyId=${propertyId}`}>
                    <Plus /> Log a repair
                  </Link>
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <JobList ctx={ctx} where={{ propertyId }} />
            </CardContent>
          </Card>
        </TabsContent>
      )}
      {ctx.can("inspection.view") && (
        <TabsContent value="inspections">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="size-4" /> Inspections
              </CardTitle>
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/reports/survey?propertyId=${propertyId}`} target="_blank" rel="noreferrer">
                    <FileDown /> Survey report
                  </a>
                </Button>
                {ctx.can("inspection.perform") && (
                  <Button asChild size="sm">
                    <Link href={`/inspections/new?propertyId=${propertyId}`}>
                      <Plus /> Start inspection
                    </Link>
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {inspections.length === 0 ? (
                <p className="text-muted-foreground text-sm">No inspections yet.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {inspections.map((i) => (
                    <li key={i.id}>
                      <Link href={`/inspections/${i.id}`} className="hover:bg-muted/40 flex items-center justify-between gap-2 p-3">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{i.title}</span>
                          <span className="text-muted-foreground block text-xs">
                            {formatDate(i.inspectedAt ?? i.scheduledFor, ctx.org.dateFormat)}
                            {i.unit ? ` · Unit ${i.unit.unitNumber}` : ""}
                          </span>
                        </span>
                        <span className="flex gap-1">
                          {i.overallRating && <StatusBadge kind="condition" value={i.overallRating} />}
                          <StatusBadge kind="inspection" value={i.status} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      )}
    </>
  );
}
