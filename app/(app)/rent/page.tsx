import Link from "next/link";
import { AlertTriangle, CheckCircle2, Phone, Plus, Receipt, TrendingUp, Wallet } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { ListToolbar } from "@/components/list-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { sp, type SearchParams } from "@/lib/query";
import { formatDate, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHODS, labelOf } from "@/lib/constants";
import { leaseBalances, rentThisMonth } from "@/lib/services/rent-overview";
import { cn } from "@/lib/utils";

export const metadata = { title: "Rent" };

export default async function RentPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("rent.view");
  const params = await searchParams;
  const view = sp(params, "view") || "owing";
  const property = sp(params, "property");
  const q = sp(params, "q").toLowerCase();
  const today = todayIn(ctx.org.timezone);
  const cur = ctx.org.currency;
  const df = ctx.org.dateFormat;
  const [rows, month, properties, recent] = await Promise.all([
    leaseBalances(ctx.db, today, { propertyId: property || undefined }),
    rentThisMonth(ctx.db, today),
    ctx.db.property.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    view === "payments"
      ? ctx.db.payment.findMany({
          where: property ? { lease: { unit: { propertyId: property } } } : {},
          include: { tenant: { select: { fullName: true } }, lease: { include: { unit: { include: { property: { select: { name: true } } } } } } },
          orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
          take: 200,
        })
      : Promise.resolve([]),
  ]);
  const filtered = rows.filter((r) => !q || r.tenantName.toLowerCase().includes(q) || r.unitNumber.toLowerCase().includes(q) || r.propertyName.toLowerCase().includes(q));
  const late = filtered.filter((r) => r.daysOverdue > 0).sort((a, b) => b.daysOverdue - a.daysOverdue);
  const arrears = rows.reduce((s, r) => s + Math.max(0, r.balance), 0);
  const pct = month.expected ? Math.round((month.collected / month.expected) * 100) : 0;

  const tabs = [
    { v: "owing", label: `Late payers (${rows.filter((r) => r.daysOverdue > 0).length})` },
    { v: "balances", label: "All balances" },
    { v: "payments", label: "Payments received" },
  ];

  return (
    <>
      <PageHeader
        title="Rent"
        description="Who has paid, who is late and how much is owed."
        actions={
          ctx.can("rent.record") && (
            <Button asChild size="lg">
              <Link href="/rent/pay">
                <Plus /> Record payment
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Rent due this month" value={formatMoney(month.expected, cur)} icon={TrendingUp} />
        <StatCard label="Received this month" value={formatMoney(month.collected, cur)} sub={month.expected ? `${pct}% of rent due` : undefined} icon={Wallet} tone={pct >= 90 ? "good" : "warn"} />
        <StatCard label="Late payers" value={rows.filter((r) => r.daysOverdue > 0).length} icon={AlertTriangle} tone={late.length ? "bad" : "good"} href="/rent?view=owing" />
        <StatCard label="Total owed" value={formatMoney(arrears, cur)} tone={arrears > 0 ? "bad" : "good"} />
      </div>
      <div className="bg-muted mb-4 inline-flex max-w-full overflow-x-auto rounded-lg p-1 no-print">
        {tabs.map((t) => (
          <Link key={t.v} href={`/rent?view=${t.v}${property ? `&property=${property}` : ""}`} className={cn("rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap", view === t.v ? "bg-background shadow-sm" : "text-muted-foreground")}>
            {t.label}
          </Link>
        ))}
      </div>
      <ListToolbar searchPlaceholder="Search tenant or unit" filters={[{ name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) }]} />

      {view === "owing" &&
        (late.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Nobody is late" description="Every tenant is up to date with their rent." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {late.map((r) => (
              <Card key={r.leaseId} className="border-destructive/30 gap-3">
                <CardHeader className="flex-row items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle>
                      <Link href={`/tenants/${r.tenantId}`} className="hover:underline">
                        {r.tenantName}
                      </Link>
                    </CardTitle>
                    <p className="text-muted-foreground text-sm">
                      {r.propertyName} · {r.unitNumber}
                    </p>
                  </div>
                  <Badge variant="destructive">{r.daysOverdue} days late</Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-muted-foreground text-xs">Overdue amount</p>
                      <p className="text-destructive text-2xl font-bold">{formatMoney(r.overdueAmount, cur)}</p>
                    </div>
                    <p className="text-muted-foreground text-xs">Unpaid since {formatDate(r.oldestUnpaidDue, df)}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button asChild variant="outline" className="flex-1">
                      <a href={`tel:${r.tenantPhone}`}>
                        <Phone /> Call
                      </a>
                    </Button>
                    {ctx.can("rent.record") && (
                      <Button asChild className="flex-1">
                        <Link href={`/rent/pay?leaseId=${r.leaseId}`}>Record payment</Link>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ))}

      {view === "balances" &&
        (filtered.length === 0 ? (
          <EmptyState icon={Wallet} title="No leases yet" />
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead className="hidden md:table-cell">Next due</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered
                  .sort((a, b) => b.balance - a.balance)
                  .map((r) => (
                    <TableRow key={r.leaseId}>
                      <TableCell>
                        <Link href={`/leases/${r.leaseId}`} className="font-medium hover:underline">
                          {r.tenantName}
                        </Link>
                        {r.status !== "ACTIVE" && <span className="text-muted-foreground ml-1 text-xs">({r.status.toLowerCase()})</span>}
                      </TableCell>
                      <TableCell className="text-sm">
                        {r.propertyName} · {r.unitNumber}
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">{r.nextDue ? `${formatMoney(r.nextDue.amount, cur)} on ${formatDate(r.nextDue.dueDate, df)}` : "—"}</TableCell>
                      <TableCell className="text-right">
                        <span className={cn("font-semibold tabular-nums", r.balance > 0 && "text-destructive", r.balance < 0 && "text-success")}>
                          {r.balance < 0 ? `${formatMoney(-r.balance, cur)} credit` : formatMoney(r.balance, cur)}
                        </span>
                        {r.daysOverdue > 0 && <span className="text-destructive block text-xs">{r.daysOverdue} days late</span>}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </Card>
        ))}

      {view === "payments" &&
        (recent.length === 0 ? (
          <EmptyState icon={Receipt} title="No payments recorded yet" />
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Tenant</TableHead>
                  <TableHead className="hidden md:table-cell">Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent
                  .filter((p) => !q || p.tenant.fullName.toLowerCase().includes(q))
                  .map((p) => (
                    <TableRow key={p.id} className={p.voided ? "text-muted-foreground line-through" : ""}>
                      <TableCell className="text-sm whitespace-nowrap">{formatDate(p.paidAt, df)}</TableCell>
                      <TableCell>
                        <span className="font-medium">{p.tenant.fullName}</span>
                        <span className="text-muted-foreground block text-xs">
                          {p.lease.unit.property.name} · {p.lease.unit.unitNumber}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">{labelOf(PAYMENT_METHODS, p.method)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatMoney(p.amount, cur)}</TableCell>
                      <TableCell className="text-right">
                        <Link href={`/rent/payments/${p.id}`} className="text-primary text-sm hover:underline">
                          {p.receiptNo}
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </Card>
        ))}
    </>
  );
}
