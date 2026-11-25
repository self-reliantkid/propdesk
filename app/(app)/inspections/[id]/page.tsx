import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown, Plus, Trash2, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Documents } from "@/components/documents";
import { ConfirmAction } from "@/components/confirm-action";
import { FormDialog } from "@/components/form-dialog";
import { ActionForm, Field, FormGrid, SubmitButton } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { assertPropertyAccess, requirePagePermission } from "@/lib/session";
import { prioritisedRepairs } from "@/lib/domain/maintenance";
import { CONDITION_RATINGS, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { addInspectionItem, createRepairsFromFindings, deleteInspection, saveInspection } from "../actions";
import { Checklist } from "./checklist";

export default async function InspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("inspection.view");
  const { id } = await params;
  const ins = await ctx.db.inspection.findUnique({
    where: { id },
    include: {
      property: { select: { id: true, name: true } },
      unit: { select: { unitNumber: true } },
      items: { include: { category: { select: { name: true } }, maintenanceJob: { select: { id: true, reference: true, status: true } } }, orderBy: [{ sortOrder: "asc" }] },
    },
  });
  if (!ins) notFound();
  try {
    assertPropertyAccess(ctx, ins.propertyId);
  } catch {
    notFound();
  }
  const canPerform = ctx.can("inspection.perform");
  const done = ins.status === "COMPLETED";
  const costs = ctx.can("maintenance.costs");
  const findings = prioritisedRepairs(ins.items.map((i) => ({ ...i, category: i.category?.name ?? null })));
  const total = findings.reduce((s, f) => s + (f.estimatedCost ?? 0), 0);
  const categories = (await ctx.db.defectCategory.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } })).map((c) => ({ value: c.id, label: c.name }));
  const counts = Object.fromEntries(CONDITION_RATINGS.values.map((r) => [r, ins.items.filter((i) => i.rating === r).length]));

  return (
    <>
      <PageHeader
        back={{ href: "/inspections", label: "Inspections" }}
        title={ins.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/properties/${ins.property.id}`} className="hover:underline">
              {ins.property.name}
            </Link>
            {ins.unit && <>· Unit {ins.unit.unitNumber}</>} · {formatDate(ins.inspectedAt ?? ins.scheduledFor, ctx.org.dateFormat)} · {ins.inspectorName}
            <StatusBadge kind="inspection" value={ins.status} />
            {ins.overallRating && (
              <>
                Overall: <StatusBadge kind="condition" value={ins.overallRating} />
              </>
            )}
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <a href={`/api/reports/survey?inspectionId=${id}`} target="_blank" rel="noreferrer">
                <FileDown /> Survey report PDF
              </a>
            </Button>
            {canPerform && !done && (
              <FormDialog trigger={<><Plus /> Add item</>} variant="outline" title="Add an item to this inspection" action={addInspectionItem.bind(null, id)}>
                <FormGrid>
                  <Field name="section" label="Section" required defaultValue={ins.items.at(-1)?.section ?? "General"} />
                  <Field name="categoryId" label="Category" options={categories} emptyOption="None" />
                </FormGrid>
                <Field name="label" label="What to check" required />
                <SubmitButton>Add item</SubmitButton>
              </FormDialog>
            )}
            {ctx.can("inspection.manage") && (
              <ConfirmAction action={deleteInspection.bind(null, id)} title="Delete this inspection?" description="Its ratings and photos will be removed. Repair jobs created from it are kept." confirmLabel="Delete" variant="ghost">
                <Trash2 /> Delete
              </ConfirmAction>
            )}
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-sm">
            {CONDITION_RATINGS.values.map((r) => (
              <span key={r} className="bg-muted rounded-md px-2 py-1">
                {labelOf(CONDITION_RATINGS, r)}: <strong>{counts[r]}</strong>
              </span>
            ))}
            <span className="bg-muted rounded-md px-2 py-1">
              Not checked: <strong>{ins.items.filter((i) => !i.rating).length}</strong>
            </span>
          </div>
          {ins.items.length === 0 ? (
            <Card>
              <CardContent className="text-muted-foreground text-sm">This inspection has no items. Use &quot;Add item&quot; to build the checklist.</CardContent>
            </Card>
          ) : (
            <Checklist
              action={saveInspection.bind(null, id)}
              items={ins.items.map((i) => ({ id: i.id, section: i.section, label: i.label, category: i.category?.name ?? null, rating: i.rating, notes: i.notes, repairNeeded: i.repairNeeded, estimatedCost: i.estimatedCost }))}
              summary={ins.summary}
              readOnly={!canPerform || done}
              showCosts={costs}
              currency={ctx.org.currency}
            />
          )}
          <Documents ctx={ctx} entityType="INSPECTION" entityId={id} kinds={["PHOTO", "OTHER"]} title="Inspection photos" description="Add a caption saying which item each photo shows." revalidate={`/inspections/${id}`} canEdit={canPerform} />
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wrench className="size-4" /> Repair list
              </CardTitle>
              <CardDescription>
                Items rated Poor or Critical, or marked &quot;Needs repair&quot;, most urgent first.{costs && total > 0 && ` Estimated total: ${formatMoney(total, ctx.org.currency)}.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {findings.length === 0 ? (
                <p className="text-muted-foreground text-sm">No repairs needed so far.</p>
              ) : (
                <ActionForm action={createRepairsFromFindings.bind(null, id)} successMessage={null}>
                  <ol className="space-y-2">
                    {findings.map((f, idx) => (
                      <li key={f.id} className="flex items-start gap-2 rounded-lg border p-2 text-sm">
                        {f.maintenanceJob ? (
                          <span className="text-muted-foreground w-5 text-center">{idx + 1}</span>
                        ) : (
                          <input type="checkbox" name="itemIds" value={f.id} defaultChecked className="accent-primary mt-0.5 size-5" aria-label={`Create repair for ${f.label}`} disabled={!ctx.can("maintenance.create")} />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">
                            {f.section}: {f.label}
                          </p>
                          <p className="flex flex-wrap items-center gap-1">
                            <StatusBadge kind="urgency" value={f.urgency} /> {f.rating && <StatusBadge kind="condition" value={f.rating} />}
                            {costs && f.estimatedCost ? <span className="text-muted-foreground">{formatMoney(f.estimatedCost, ctx.org.currency)}</span> : null}
                          </p>
                          {f.notes && <p className="text-muted-foreground mt-1">{f.notes}</p>}
                          {f.maintenanceJob && (
                            <Link href={`/maintenance/${f.maintenanceJob.id}`} className="text-primary text-xs hover:underline">
                              Repair {f.maintenanceJob.reference} created
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {ctx.can("maintenance.create") && findings.some((f) => !f.maintenanceJob) && <SubmitButton className="w-full sm:w-full">Create repair jobs for ticked items</SubmitButton>}
                </ActionForm>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
