import Link from "next/link";
import { HardHat, Phone, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { FormDialog } from "@/components/form-dialog";
import { Stars } from "@/components/stars";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requirePagePermission } from "@/lib/session";
import { ci, sp, type SearchParams } from "@/lib/query";
import { contractorPerformance } from "@/lib/domain/maintenance";
import { formatMoney } from "@/lib/money";
import { saveContractor } from "./actions";
import { ContractorFields } from "./contractor-fields";

export const metadata = { title: "Contractors" };

export default async function ContractorsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("contractor.view");
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const show = sp(params, "show");
  const sort = sp(params, "sort") || "name";
  const contractors = await ctx.db.contractor.findMany({
    where: { active: show !== "inactive", ...(q ? { OR: [{ name: ci(q) }, { company: ci(q) }, { trade: ci(q) }] } : {}) },
    include: { jobs: { select: { status: true, quotedCost: true, actualCost: true, contractorRating: true } } },
    orderBy: { name: "asc" },
  });
  const rows = contractors.map((c) => ({ ...c, perf: contractorPerformance(c.jobs) }));
  if (sort === "rating") rows.sort((a, b) => (b.perf.avgRating ?? 0) - (a.perf.avgRating ?? 0));
  if (sort === "jobs") rows.sort((a, b) => b.perf.jobsDone - a.perf.jobsDone);
  const showCosts = ctx.can("maintenance.costs");
  return (
    <>
      <PageHeader
        title="Contractors"
        description="Tradespeople you use, with their track record."
        actions={
          ctx.can("contractor.edit") && (
            <FormDialog trigger={<><Plus /> Add contractor</>} size="lg" title="Add a contractor" action={saveContractor.bind(null, null)} wide>
              <ContractorFields />
            </FormDialog>
          )
        }
      />
      <ListToolbar
        searchPlaceholder="Search name, company or trade"
        filters={[{ name: "show", label: "Show", options: [{ value: "inactive", label: "Not in use" }] }]}
        sorts={[{ value: "name", label: "Name" }, { value: "rating", label: "Best rated" }, { value: "jobs", label: "Most jobs" }]}
      />
      {rows.length === 0 ? (
        <EmptyState icon={HardHat} title="No contractors yet" description="Add the plumbers, electricians, masons and others you call for repairs." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => (
            <Card key={c.id} className="gap-2">
              <CardContent className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/contractors/${c.id}`} className="font-semibold hover:underline">
                      {c.name}
                    </Link>
                    <p className="text-muted-foreground truncate text-sm">{[c.trade, c.company].filter(Boolean).join(" · ") || "—"}</p>
                  </div>
                  {c.perf.jobsOpen > 0 && <Badge variant="info">{c.perf.jobsOpen} open</Badge>}
                </div>
                <Stars value={c.perf.avgRating} />
                <p className="text-muted-foreground text-xs">
                  {c.perf.jobsDone} jobs completed
                  {showCosts && c.perf.costVsQuote !== null && ` · ${c.perf.costVsQuote > 1 ? `${Math.round((c.perf.costVsQuote - 1) * 100)}% over` : `${Math.round((1 - c.perf.costVsQuote) * 100)}% under`} quote on average`}
                  {showCosts && c.perf.totalSpent > 0 && ` · ${formatMoney(c.perf.totalSpent, ctx.org.currency)} spent`}
                </p>
                <a href={`tel:${c.phone}`} className="text-primary inline-flex items-center gap-1 text-sm hover:underline">
                  <Phone className="size-4" /> {c.phone}
                </a>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
