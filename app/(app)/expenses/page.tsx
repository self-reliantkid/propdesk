import Link from "next/link";
import { Paperclip, Plus, Receipt, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { StatCard } from "@/components/stat-card";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { ci, pageOf, sp, type SearchParams } from "@/lib/query";
import { EXPENSE_CATEGORIES, labelOf } from "@/lib/constants";
import { formatDate, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PERIOD_OPTIONS, periodRange } from "@/lib/periods";
import type { Prisma } from "@prisma/client";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("expense.view");
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const property = sp(params, "property");
  const category = sp(params, "category");
  const period = sp(params, "period") || "this-year";
  const { page, skip, take } = pageOf(params);
  const today = todayIn(ctx.org.timezone);
  const range = periodRange(period, today);
  const where: Prisma.ExpenseWhereInput = {
    date: { gte: range.from, lte: range.to },
    ...(property ? { propertyId: property } : {}),
    ...(category ? { category } : {}),
    ...(q ? { OR: [{ description: ci(q) }, { vendor: ci(q) }, { reference: ci(q) }] } : {}),
  };
  const [expenses, total, sum, byCat, properties] = await Promise.all([
    ctx.db.expense.findMany({ where, include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], skip, take }),
    ctx.db.expense.count({ where }),
    ctx.db.expense.aggregate({ where, _sum: { amount: true } }),
    ctx.db.expense.groupBy({ by: ["category"], where, _sum: { amount: true } }),
    ctx.db.property.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const docCounts = await ctx.db.document.groupBy({ by: ["entityId"], where: { entityType: "EXPENSE", entityId: { in: expenses.map((e) => e.id) } }, _count: true });
  const hasDoc = new Set(docCounts.map((d) => d.entityId));
  const cur = ctx.org.currency;
  const top = [...byCat].sort((a, b) => (b._sum.amount ?? 0) - (a._sum.amount ?? 0)).slice(0, 3);

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Money spent on your properties. Completed repairs are added here automatically."
        actions={
          ctx.can("expense.edit") && (
            <Button asChild size="lg">
              <Link href="/expenses/new">
                <Plus /> Add expense
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Total · ${range.label}`} value={formatMoney(sum._sum.amount ?? 0, cur)} icon={Receipt} />
        {top.map((c) => (
          <StatCard key={c.category} label={labelOf(EXPENSE_CATEGORIES, c.category)} value={formatMoney(c._sum.amount ?? 0, cur)} href={`/expenses?period=${period}&category=${c.category}`} />
        ))}
      </div>
      <ListToolbar
        searchPlaceholder="Search description, payee or reference"
        filters={[
          { name: "period", label: "Period", options: PERIOD_OPTIONS },
          { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
          { name: "category", label: "Type", options: EXPENSE_CATEGORIES.list },
        ]}
      />
      {expenses.length === 0 ? (
        <EmptyState icon={Receipt} title="No expenses in this period" description="Record taxes, insurance, utilities and other costs to see your true profit." />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="hidden md:table-cell">Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-sm whitespace-nowrap">{formatDate(e.date, ctx.org.dateFormat)}</TableCell>
                  <TableCell>
                    <Link href={`/expenses/${e.id}`} className="font-medium hover:underline">
                      {e.description}
                    </Link>
                    {e.maintenanceJobId && <Wrench className="text-muted-foreground ml-1 inline size-3.5" aria-label="From a repair job" />}
                    {hasDoc.has(e.id) && <Paperclip className="text-muted-foreground ml-1 inline size-3.5" aria-label="Has receipt" />}
                    <span className="text-muted-foreground block text-xs">
                      {e.property.name}
                      {e.unit ? ` · Unit ${e.unit.unitNumber}` : ""}
                      {e.vendor ? ` · ${e.vendor}` : ""}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{labelOf(EXPENSE_CATEGORIES, e.category)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatMoney(e.amount, cur)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2}>Total ({total} expenses)</TableCell>
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right tabular-nums">{formatMoney(sum._sum.amount ?? 0, cur)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </Card>
      )}
      <Pagination page={page} total={total} params={params} />
    </>
  );
}
