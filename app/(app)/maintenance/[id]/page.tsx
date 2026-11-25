import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Pencil, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { DetailList } from "@/components/detail-list";
import { Documents } from "@/components/documents";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmAction } from "@/components/confirm-action";
import { Stars } from "@/components/stars";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { assertPropertyAccess, requirePagePermission } from "@/lib/session";
import { JOB_SOURCES, JOB_STATUS, labelOf } from "@/lib/constants";
import { STATUS_FLOW } from "@/lib/domain/maintenance";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { changeJobStatus, deleteJob } from "../actions";
import { StatusForm } from "./status-form";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("maintenance.view");
  const { id } = await params;
  const job = await ctx.db.maintenanceJob.findUnique({
    where: { id },
    include: {
      property: { select: { id: true, name: true } },
      unit: { select: { id: true, unitNumber: true } },
      category: { select: { name: true } },
      contractor: true,
      assignedUser: { select: { name: true } },
      expense: { select: { id: true } },
      updates: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!job) notFound();
  try {
    assertPropertyAccess(ctx, job.propertyId);
  } catch {
    notFound();
  }
  const costs = ctx.can("maintenance.costs");
  const cur = ctx.org.currency;
  const df = ctx.org.dateFormat;
  const canUpdate = ctx.can("maintenance.update");
  const next = (STATUS_FLOW[job.status as keyof typeof STATUS_FLOW] ?? []).filter((s) => costs || s !== "APPROVED");
  return (
    <>
      <PageHeader
        back={{ href: "/maintenance", label: "Repairs" }}
        title={
          <span>
            <span className="text-muted-foreground mr-2 font-mono text-lg">{job.reference}</span>
            {job.title}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="urgency" value={job.urgency} /> <StatusBadge kind="job" value={job.status} />
            <Link href={`/properties/${job.property.id}?tab=repairs`} className="hover:underline">
              {job.property.name}
            </Link>
            {job.unit && <>· Unit {job.unit.unitNumber}</>}
          </span>
        }
        actions={
          <>
            {canUpdate && (
              <Button asChild variant="outline">
                <Link href={`/maintenance/${id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            )}
            {ctx.can("maintenance.delete") && (
              <ConfirmAction action={deleteJob.bind(null, id)} title="Delete this repair?" description="This removes the repair, its history and any linked expense. Consider cancelling it instead to keep the record." confirmLabel="Delete" variant="ghost">
                <Trash2 /> Delete
              </ConfirmAction>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm whitespace-pre-wrap">{job.description}</p>
              <DetailList
                items={[
                  { label: "Category", value: job.category?.name },
                  { label: "Defect type", value: job.defectType },
                  { label: "Location", value: job.location },
                  { label: "Reported by", value: `${job.reportedByName ?? "—"} on ${formatDate(job.reportedAt, df)}` },
                  { label: "Source", value: labelOf(JOB_SOURCES, job.source) },
                  { label: "Target date", value: formatDate(job.dueDate, df) },
                  { label: "Contractor", value: job.contractor ? <Link href={`/contractors/${job.contractor.id}`} className="hover:underline">{job.contractor.name} · {job.contractor.phone}</Link> : null },
                  { label: "Staff responsible", value: job.assignedUser?.name },
                  ...(costs
                    ? [
                        { label: "Our estimate", value: job.estimatedCost != null ? formatMoney(job.estimatedCost, cur) : null },
                        { label: "Quoted", value: job.quotedCost != null ? formatMoney(job.quotedCost, cur) : null },
                        {
                          label: "Final cost",
                          value:
                            job.actualCost != null ? (
                              <span>
                                {formatMoney(job.actualCost, cur)}
                                {job.quotedCost ? <span className="text-muted-foreground"> ({job.actualCost > job.quotedCost ? "+" : ""}{Math.round((job.actualCost / job.quotedCost - 1) * 100)}% vs quote)</span> : null}
                                {job.expense && <Link href={`/expenses?q=${job.reference}`} className="text-primary ml-2 text-xs hover:underline">in expenses</Link>}
                              </span>
                            ) : null,
                        },
                      ]
                    : []),
                  { label: "Completed", value: formatDate(job.completedAt, df) },
                  { label: "Contractor rating", value: job.contractorRating ? <Stars value={job.contractorRating} /> : null },
                ]}
              />
              {job.resolutionNotes && (
                <div className="bg-success/5 rounded-lg border p-3 text-sm">
                  <p className="font-medium">Work done</p>
                  <p className="whitespace-pre-wrap">{job.resolutionNotes}</p>
                </div>
              )}
            </CardContent>
          </Card>
          <Documents ctx={ctx} entityType="MAINTENANCE" entityId={id} kinds={["BEFORE_PHOTO", "AFTER_PHOTO", "PHOTO"]} title="Before & after photos" revalidate={`/maintenance/${id}`} canEdit={canUpdate} />
          {costs && <Documents ctx={ctx} entityType="MAINTENANCE" entityId={id} kinds={["QUOTATION", "INVOICE", "RECEIPT"]} title="Quotations & invoices" revalidate={`/maintenance/${id}`} canEdit={canUpdate} />}
        </div>
        <div className="space-y-4">
          {canUpdate && (
            <Card>
              <CardHeader>
                <CardTitle>Update this repair</CardTitle>
              </CardHeader>
              <CardContent>
                <StatusForm action={changeJobStatus.bind(null, id)} current={job.status} next={next} showCosts={costs} currency={cur} hasContractor={!!job.contractorId} quotedCost={job.quotedCost} actualCost={job.actualCost} />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="size-4" /> History
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3 border-l pl-4">
                {job.updates.map((u) => (
                  <li key={u.id} className="relative">
                    <span className="bg-primary absolute top-1.5 -left-[21px] size-2.5 rounded-full" />
                    <p className="text-sm font-medium">{u.toStatus ? `${labelOf(JOB_STATUS, u.toStatus)}` : "Note"}</p>
                    {u.note && <p className="text-sm whitespace-pre-wrap">{u.note}</p>}
                    <p className="text-muted-foreground text-xs">
                      {u.user?.name ?? "System"} · {formatDateTime(u.createdAt, ctx.org.timezone)}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
