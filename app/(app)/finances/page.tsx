import Link from "next/link";
import { FileDown, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { StatCard } from "@/components/stat-card";
import { GroupedBars } from "@/components/charts";
import { SERIES } from "@/lib/chart-colors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { sp, type SearchParams } from "@/lib/query";
import { endOfYear, startOfYear, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { financeSummary } from "@/lib/services/finance";
import { EXPENSE_CATEGORIES, labelOf } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const metadata = { title: "Profit & loss" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function FinancesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("reports.financial");
  const params = await searchParams;
  const today = todayIn(ctx.org.timezone);
  const year = Number(sp(params, "year")) || today.getUTCFullYear();
  const property = sp(params, "property") || undefined;
  const cur = ctx.org.currency;
  const [summary, properties, first] = await Promise.all([
    financeSummary(ctx.db, startOfYear(year), endOfYear(year), { propertyId: property }),
    ctx.db.property.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.payment.findFirst({ orderBy: { paidAt: "asc" }, select: { paidAt: true } }),
  ]);
  const firstYear = Math.min(first?.paidAt.getUTCFullYear() ?? year, year);
  const years = Array.from({ length: today.getUTCFullYear() - firstYear + 2 }, (_, i) => today.getUTCFullYear() + 1 - i).filter((y) => y >= firstYear - 1);
  const chart = summary.months.map((m) => ({ label: MONTHS[Number(m.slice(5)) - 1], income: summary.totals.months[m].income / 100, expenses: summary.totals.months[m].expenses / 100 }));
  const t = summary.totals;
  const margin = t.income ? Math.round((t.profit / t.income) * 100) : 0;

  return (
    <>
      <PageHeader
        title="Profit & loss"
        description="Rent received against money spent, per property. Only owners can see this page."
        actions={
          <Button asChild variant="outline" size="lg">
            <a href={`/api/reports?kind=profit&range=year&year=${year}${property ? `&property=${property}` : ""}`} target="_blank" rel="noreferrer">
              <FileDown /> Yearly report PDF
            </a>
          </Button>
        }
      />
      <ListToolbar
        search={false}
        filters={[
          { name: "year", label: "Year", defaultValue: String(year), options: years.map((y) => ({ value: String(y), label: `Year ${y}` })) },
          { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
        ]}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Income ${year}`} value={formatMoney(t.income, cur)} icon={TrendingUp} sub="Rent received" />
        <StatCard label={`Expenses ${year}`} value={formatMoney(t.expenses, cur)} icon={TrendingDown} />
        <StatCard label="Profit" value={formatMoney(t.profit, cur)} tone={t.profit >= 0 ? "good" : "bad"} icon={Wallet} />
        <StatCard label="Profit margin" value={t.income ? `${margin}%` : "—"} sub="Profit as % of income" />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>Month by month, {year}</CardTitle>
            <CardDescription>Income and expenses each month.</CardDescription>
          </CardHeader>
          <CardContent>
            <GroupedBars
              data={chart}
              currency={cur}
              series={[
                { key: "income", name: "Income", color: SERIES.blue },
                { key: "expenses", name: "Expenses", color: SERIES.orange },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Where the money went</CardTitle>
          </CardHeader>
          <CardContent>
            {Object.keys(t.byCategory).length === 0 ? (
              <p className="text-muted-foreground text-sm">No expenses this year.</p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(t.byCategory)
                  .sort((a, b) => b[1] - a[1])
                  .map(([c, v]) => (
                    <li key={c}>
                      <div className="flex justify-between text-sm">
                        <Link href={`/expenses?period=all&category=${c}`} className="hover:underline">
                          {labelOf(EXPENSE_CATEGORIES, c)}
                        </Link>
                        <span className="tabular-nums">{formatMoney(v, cur)}</span>
                      </div>
                      <div className="bg-muted mt-1 h-2 rounded-full">
                        <div className="h-2 rounded-full" style={{ width: `${(v / t.expenses) * 100}%`, background: SERIES.orange }} />
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <Card className="mt-4 py-0">
        <CardHeader className="pt-5">
          <CardTitle>Profit per property, {year}</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Property</TableHead>
              <TableHead className="text-right">Income</TableHead>
              <TableHead className="text-right">Expenses</TableHead>
              <TableHead className="text-right">Profit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.rows.map((r) => (
              <TableRow key={r.propertyId}>
                <TableCell>
                  <Link href={`/properties/${r.propertyId}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(r.income, cur)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(r.expenses, cur)}</TableCell>
                <TableCell className={cn("text-right font-semibold tabular-nums", r.profit < 0 && "text-destructive")}>{formatMoney(r.profit, cur)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>Total</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(t.income, cur)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(t.expenses, cur)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(t.profit, cur)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </Card>
      <Card className="mt-4 py-0">
        <CardHeader className="pt-5">
          <CardTitle>Monthly table</CardTitle>
          <CardDescription>The numbers behind the chart.</CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Income</TableHead>
              <TableHead className="text-right">Expenses</TableHead>
              <TableHead className="text-right">Profit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.months.map((m) => {
              const v = t.months[m];
              return (
                <TableRow key={m}>
                  <TableCell>
                    {MONTHS[Number(m.slice(5)) - 1]} {m.slice(0, 4)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(v.income, cur)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(v.expenses, cur)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", v.income - v.expenses < 0 && "text-destructive")}>{formatMoney(v.income - v.expenses, cur)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
