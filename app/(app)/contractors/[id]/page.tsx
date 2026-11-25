import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Pencil, Phone } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Stars } from "@/components/stars";
import { StatusBadge } from "@/components/status-badge";
import { FormDialog } from "@/components/form-dialog";
import { Documents } from "@/components/documents";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { contractorPerformance } from "@/lib/domain/maintenance";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { saveContractor } from "../actions";
import { ContractorFields } from "../contractor-fields";

export default async function ContractorPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("contractor.view");
  const { id } = await params;
  const c = await ctx.db.contractor.findUnique({
    where: { id },
    include: { jobs: { include: { property: { select: { name: true } } }, orderBy: { reportedAt: "desc" } } },
  });
  if (!c) notFound();
  const perf = contractorPerformance(c.jobs);
  const showCosts = ctx.can("maintenance.costs");
  const cur = ctx.org.currency;
  const jobs = ctx.propertyIds ? c.jobs.filter((j) => ctx.propertyIds!.includes(j.propertyId)) : c.jobs;
  return (
    <>
      <PageHeader
        back={{ href: "/contractors", label: "All contractors" }}
        title={c.name}
        description={
          <span className="flex flex-wrap gap-x-4">
            <span>{[c.trade, c.company].filter(Boolean).join(" · ")}</span>
            <a href={`tel:${c.phone}`} className="flex items-center gap-1 hover:underline">
              <Phone className="size-4" />
              {c.phone}
            </a>
            {c.email && (
              <a href={`mailto:${c.email}`} className="flex items-center gap-1 hover:underline">
                <Mail className="size-4" />
                {c.email}
              </a>
            )}
          </span>
        }
        actions={
          ctx.can("contractor.edit") && (
            <FormDialog trigger={<><Pencil /> Edit</>} variant="outline" title={`Edit ${c.name}`} action={saveContractor.bind(null, id)} wide>
              <ContractorFields c={c} />
            </FormDialog>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Jobs completed" value={perf.jobsDone} sub={`${perf.jobsOpen} open now`} />
        <StatCard label="Average rating" value={<Stars value={perf.avgRating} />} />
        {showCosts && <StatCard label="Total paid" value={formatMoney(perf.totalSpent, cur)} sub={`Average ${formatMoney(perf.avgCost, cur)} per job`} />}
        {showCosts && (
          <StatCard
            label="Actual cost vs quote"
            value={perf.costVsQuote === null ? "—" : `${perf.costVsQuote > 1 ? "+" : ""}${Math.round((perf.costVsQuote - 1) * 100)}%`}
            tone={perf.costVsQuote !== null && perf.costVsQuote > 1.1 ? "bad" : "good"}
            sub="Positive means final cost is usually above the quote"
          />
        )}
      </div>
      <div className="space-y-4">
        {c.notes && (
          <Card>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{c.notes}</p>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Job history</CardTitle>
          </CardHeader>
          <CardContent>
            {jobs.length === 0 ? (
              <p className="text-muted-foreground text-sm">No jobs assigned yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead>
                    <TableHead>Status</TableHead>
                    {showCosts && <TableHead className="text-right">Quote</TableHead>}
                    {showCosts && <TableHead className="text-right">Actual</TableHead>}
                    <TableHead className="hidden sm:table-cell">Rating</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {jobs.map((j) => (
                    <TableRow key={j.id}>
                      <TableCell>
                        <Link href={`/maintenance/${j.id}`} className="font-medium hover:underline">
                          {j.reference} · {j.title}
                        </Link>
                        <span className="text-muted-foreground block text-xs">
                          {j.property.name} · {formatDate(j.reportedAt, ctx.org.dateFormat)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge kind="job" value={j.status} />
                      </TableCell>
                      {showCosts && <TableCell className="text-right tabular-nums">{j.quotedCost != null ? formatMoney(j.quotedCost, cur) : "—"}</TableCell>}
                      {showCosts && <TableCell className="text-right tabular-nums">{j.actualCost != null ? formatMoney(j.actualCost, cur) : "—"}</TableCell>}
                      <TableCell className="hidden sm:table-cell">{j.contractorRating ? <Stars value={j.contractorRating} /> : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Documents ctx={ctx} entityType="CONTRACTOR" entityId={id} kinds={["OTHER"]} title="Documents" description="e.g. certificates, ID, contracts" revalidate={`/contractors/${id}`} canEdit={ctx.can("contractor.edit")} />
      </div>
    </>
  );
}
