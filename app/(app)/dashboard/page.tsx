import Link from "next/link";
import { AlertTriangle, Building2, CalendarClock, FileWarning, Home, Plus, Receipt, TrendingUp, Wallet, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { GroupedBars } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireStaff, propertyScope, propertyIdScope } from "@/lib/session";
import { SERIES } from "@/lib/chart-colors";
import { addDays, diffDays, endOfMonth, formatDate, startOfMonth, todayIn, utcDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { OPEN_JOB_STATUSES } from "@/lib/constants";
import { leaseBalances, rentThisMonth } from "@/lib/services/rent-overview";
import { financeSummary } from "@/lib/services/finance";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dashboard" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function Section({ title, description, href, linkText = "See all", children }: { title: string; description?: string; href?: string; linkText?: string; children: React.ReactNode }) {
  return (
    <Card className="gap-3">
      <CardHeader className="flex-row items-start justify-between gap-2">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {href && (
          <Link href={href} className="text-primary shrink-0 text-sm hover:underline">
            {linkText}
          </Link>
        )}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground py-2 text-sm">{children}</p>;
}

export default async function Dashboard() {
  const ctx = await requireStaff();
  const today = todayIn(ctx.org.timezone);
  const cur = ctx.org.currency;
  const money = (v: number) => formatMoney(v, cur);
  const canRent = ctx.can("rent.view");
  const canLease = ctx.can("lease.view");
  const canExpense = ctx.can("expense.view");
  const canProfit = ctx.can("reports.financial");
  const scope = propertyScope(ctx);

  const [units, occupied, openJobs, emergencies, recentJobs, upcomingInspections, dueJobs] = await Promise.all([
    ctx.db.unit.count({ where: { property: { archived: false, ...propertyIdScope(ctx) } } }),
    ctx.db.unit.count({ where: { status: "OCCUPIED", property: { archived: false, ...propertyIdScope(ctx) } } }),
    ctx.db.maintenanceJob.count({ where: { status: { in: OPEN_JOB_STATUSES }, ...scope } }),
    ctx.db.maintenanceJob.count({ where: { status: { in: OPEN_JOB_STATUSES }, urgency: "EMERGENCY", ...scope } }),
    ctx.db.maintenanceJob.findMany({
      where: { status: { in: OPEN_JOB_STATUSES }, ...scope },
      orderBy: [{ reportedAt: "desc" }],
      take: 6,
      include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } },
    }),
    ctx.can("inspection.view")
      ? ctx.db.inspection.findMany({
          where: { status: { in: ["SCHEDULED", "DRAFT"] }, scheduledFor: { lte: addDays(today, 30) }, ...scope },
          orderBy: { scheduledFor: "asc" },
          take: 5,
          include: { property: { select: { name: true } } },
        })
      : [],
    ctx.db.maintenanceJob.findMany({
      where: { status: { in: OPEN_JOB_STATUSES }, dueDate: { not: null, lte: addDays(today, 30) }, ...scope },
      orderBy: { dueDate: "asc" },
      take: 5,
      include: { property: { select: { name: true } } },
    }),
  ]);

  const [rent, balances, ending, recentPayments, expensesMonth, finance6] = await Promise.all([
    canRent ? rentThisMonth(ctx.db, today) : null,
    canRent ? leaseBalances(ctx.db, today) : [],
    canLease
      ? ctx.db.lease.findMany({
          where: { status: "ACTIVE", endDate: { gte: today, lte: addDays(today, 60) }, renewedBy: null },
          orderBy: { endDate: "asc" },
          take: 6,
          include: { tenant: { select: { fullName: true } }, unit: { select: { unitNumber: true, property: { select: { name: true } } } } },
        })
      : [],
    canRent
      ? ctx.db.payment.findMany({ where: { voided: false }, orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }], take: 5, include: { tenant: { select: { fullName: true } } } })
      : [],
    canExpense ? ctx.db.expense.aggregate({ where: { date: { gte: startOfMonth(today), lte: endOfMonth(today) } }, _sum: { amount: true } }) : null,
    canProfit ? financeSummary(ctx.db, utcDate(today.getUTCFullYear(), today.getUTCMonth() - 5, 1), endOfMonth(today)) : null,
  ]);

  // Rent due vs received for the last 6 months
  let trend: { label: string; due: number; received: number }[] = [];
  if (canRent) {
    const from = utcDate(today.getUTCFullYear(), today.getUTCMonth() - 5, 1);
    const [charges, payments] = await Promise.all([
      ctx.db.charge.findMany({ where: { dueDate: { gte: from, lte: endOfMonth(today) } }, select: { dueDate: true, amount: true } }),
      ctx.db.payment.findMany({ where: { voided: false, paidAt: { gte: from, lte: endOfMonth(today) } }, select: { paidAt: true, amount: true } }),
    ]);
    trend = Array.from({ length: 6 }, (_, i) => {
      const d = utcDate(from.getUTCFullYear(), from.getUTCMonth() + i, 1);
      const key = d.toISOString().slice(0, 7);
      return {
        label: MONTHS[d.getUTCMonth()],
        due: charges.filter((c) => c.dueDate.toISOString().startsWith(key)).reduce((s, c) => s + c.amount, 0) / 100,
        received: payments.filter((p) => p.paidAt.toISOString().startsWith(key)).reduce((s, p) => s + p.amount, 0) / 100,
      };
    });
  }

  const late = balances.filter((b) => b.overdueAmount > 0).sort((a, b) => b.daysOverdue - a.daysOverdue);
  const overdueTotal = late.reduce((s, b) => s + b.overdueAmount, 0);
  const rate = rent && rent.expected ? Math.round((rent.collected / rent.expected) * 100) : null;
  const occupancy = units ? Math.round((occupied / units) * 100) : 0;
  const profitMonth = finance6?.totals.months[today.toISOString().slice(0, 7)];
  const hasNothing = units === 0;

  return (
    <>
      <PageHeader
        title={`Good ${greeting(ctx.org.timezone)}, ${ctx.user.name.split(" ")[0]}`}
        description={`${formatDate(today, "EEEE d MMMM yyyy")} · ${ctx.org.name}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {ctx.can("rent.record") && (
              <Button asChild size="lg">
                <Link href="/rent/pay">
                  <Wallet /> Record payment
                </Link>
              </Button>
            )}
            {ctx.can("maintenance.create") && (
              <Button asChild size="lg" variant="outline">
                <Link href="/maintenance/new">
                  <Plus /> Log a repair
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {hasNothing && ctx.can("property.edit") && (
        <Card className="border-primary/30 bg-primary/5 mb-4">
          <CardHeader>
            <CardTitle>Get started</CardTitle>
            <CardDescription>Add your first property and its units, then tenants and leases. Or import everything from a spreadsheet.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/properties/new">Add a property</Link>
            </Button>
            {ctx.can("data.import") && (
              <Button asChild variant="outline">
                <Link href="/data">Import from Excel / CSV</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {rent && (
          <StatCard
            label="Rent collected this month"
            value={money(rent.collected)}
            sub={`of ${money(rent.expected)} due${rate !== null ? ` · ${rate}%` : ""}`}
            icon={TrendingUp}
            tone={rate === null || rate >= 90 ? "good" : rate >= 60 ? "warn" : "bad"}
            href="/rent?view=payments"
          />
        )}
        {canRent && (
          <StatCard
            label="Overdue rent"
            value={money(overdueTotal)}
            sub={late.length ? `${late.length} tenant${late.length > 1 ? "s" : ""} behind` : "Nobody is behind"}
            icon={FileWarning}
            tone={late.length ? "bad" : "good"}
            href="/rent"
          />
        )}
        <StatCard label="Occupancy" value={`${occupancy}%`} sub={`${occupied} of ${units} units let`} icon={Building2} href="/properties?view=units" />
        <StatCard
          label="Open repairs"
          value={openJobs}
          sub={emergencies ? `${emergencies} emergency` : "No emergencies"}
          icon={Wrench}
          tone={emergencies ? "bad" : openJobs ? "warn" : "good"}
          href="/maintenance"
        />
        {expensesMonth && <StatCard label="Expenses this month" value={money(expensesMonth._sum.amount ?? 0)} icon={Receipt} href="/expenses?period=this-month" />}
        {profitMonth && (
          <StatCard
            label="Profit this month"
            value={money(profitMonth.income - profitMonth.expenses)}
            sub="Rent received minus expenses"
            tone={profitMonth.income - profitMonth.expenses >= 0 ? "good" : "bad"}
            icon={Wallet}
            href="/finances"
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {canRent && (
          <Section title="Late payers" description="Tenants with rent past its due date." href="/rent">
            {late.length === 0 ? (
              <Empty>Everyone is up to date.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tenant</TableHead>
                    <TableHead className="hidden sm:table-cell">Unit</TableHead>
                    <TableHead className="text-right">Owes</TableHead>
                    <TableHead className="text-right">Days late</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {late.slice(0, 6).map((b) => (
                    <TableRow key={b.leaseId}>
                      <TableCell>
                        <Link href={`/tenants/${b.tenantId}`} className="font-medium hover:underline">
                          {b.tenantName}
                        </Link>
                        <p className="text-muted-foreground text-xs sm:hidden">
                          {b.propertyName} {b.unitNumber}
                        </p>
                      </TableCell>
                      <TableCell className="hidden text-sm sm:table-cell">
                        {b.propertyName} {b.unitNumber}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{money(b.overdueAmount)}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", b.daysOverdue > 30 && "text-destructive font-semibold")}>{b.daysOverdue}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Section>
        )}

        {canRent && (
          <Section title="Rent due vs received" description="Last 6 months.">
            <GroupedBars
              data={trend}
              currency={cur}
              height={230}
              series={[
                { key: "due", name: "Rent due", color: SERIES.blue },
                { key: "received", name: "Received", color: SERIES.orange },
              ]}
            />
            <details className="mt-2 text-sm">
              <summary className="text-muted-foreground cursor-pointer">Show as a table</summary>
              <Table className="mt-2">
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">Rent due</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {trend.map((t) => (
                    <TableRow key={t.label}>
                      <TableCell>{t.label}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(Math.round(t.due * 100))}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(Math.round(t.received * 100))}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </details>
          </Section>
        )}

        <Section title="Open repairs" description={emergencies ? `${emergencies} emergency job${emergencies > 1 ? "s need" : " needs"} attention.` : "Newest first."} href="/maintenance">
          {recentJobs.length === 0 ? (
            <Empty>No open repairs.</Empty>
          ) : (
            <ul className="divide-y">
              {recentJobs.map((j) => (
                <li key={j.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <Link href={`/maintenance/${j.id}`} className="block truncate text-sm font-medium hover:underline">
                      {j.urgency === "EMERGENCY" && <AlertTriangle className="text-destructive mr-1 inline size-4" aria-label="Emergency" />}
                      {j.reference} · {j.title}
                    </Link>
                    <p className="text-muted-foreground text-xs">
                      {j.property.name}
                      {j.unit ? ` ${j.unit.unitNumber}` : ""} · reported {formatDate(j.reportedAt, ctx.org.dateFormat)}
                    </p>
                  </div>
                  <StatusBadge kind="job" value={j.status} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        {canLease && (
          <Section title="Leases ending soon" description="In the next 60 days and not yet renewed." href="/leases?status=ACTIVE">
            {ending.length === 0 ? (
              <Empty>No leases ending in the next 60 days.</Empty>
            ) : (
              <ul className="divide-y">
                {ending.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <Link href={`/leases/${l.id}`} className="block truncate text-sm font-medium hover:underline">
                        {l.tenant.fullName}
                      </Link>
                      <p className="text-muted-foreground text-xs">
                        {l.unit.property.name} {l.unit.unitNumber} · ends {formatDate(l.endDate, ctx.org.dateFormat)}
                      </p>
                    </div>
                    <span className={cn("shrink-0 text-sm tabular-nums", diffDays(l.endDate!, today) <= 14 && "text-destructive font-semibold")}>
                      {diffDays(l.endDate!, today)} days
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        <Section title="Coming up" description="Inspections and scheduled maintenance in the next 30 days." href="/schedules" linkText="Preventive plan">
          {upcomingInspections.length + dueJobs.length === 0 ? (
            <Empty>Nothing scheduled in the next 30 days.</Empty>
          ) : (
            <ul className="divide-y">
              {[
                ...upcomingInspections.map((i) => ({ id: i.id, href: `/inspections/${i.id}`, title: i.title, where: i.property.name, date: i.scheduledFor!, kind: "Inspection" })),
                ...dueJobs.map((j) => ({ id: j.id, href: `/maintenance/${j.id}`, title: j.title, where: j.property.name, date: j.dueDate!, kind: "Maintenance" })),
              ]
                .sort((a, b) => a.date.getTime() - b.date.getTime())
                .map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <CalendarClock className="text-muted-foreground size-4 shrink-0" />
                      <div className="min-w-0">
                        <Link href={x.href} className="block truncate text-sm font-medium hover:underline">
                          {x.title}
                        </Link>
                        <p className="text-muted-foreground text-xs">
                          {x.kind} · {x.where}
                        </p>
                      </div>
                    </div>
                    <span className={cn("shrink-0 text-sm", x.date < today && "text-destructive font-semibold")}>{x.date < today ? "Overdue" : formatDate(x.date, ctx.org.dateFormat)}</span>
                  </li>
                ))}
            </ul>
          )}
        </Section>

        {canRent && (
          <Section title="Latest payments" href="/rent?view=payments">
            {recentPayments.length === 0 ? (
              <Empty>No payments recorded yet.</Empty>
            ) : (
              <ul className="divide-y">
                {recentPayments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <Link href={`/rent/payments/${p.id}`} className="block truncate text-sm font-medium hover:underline">
                        {p.tenant.fullName}
                      </Link>
                      <p className="text-muted-foreground text-xs">
                        {p.receiptNo} · {formatDate(p.paidAt, ctx.org.dateFormat)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums">{money(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        {!canRent && (
          <Section title="My properties" href="/properties">
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <Home className="size-4" />
              {ctx.propertyIds?.length === 0
                ? "No properties are assigned to you yet. Ask the owner to assign you."
                : `You look after ${ctx.propertyIds ? ctx.propertyIds.length : "all"} propert${ctx.propertyIds?.length === 1 ? "y" : "ies"}.`}
            </p>
          </Section>
        )}
      </div>
    </>
  );
}

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}
