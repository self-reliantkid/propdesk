import Link from "next/link";
import { ClipboardCheck, FileText, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requirePagePermission, propertyScope } from "@/lib/session";
import { sp, type SearchParams } from "@/lib/query";
import { INSPECTION_STATUS } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import type { Prisma } from "@prisma/client";

export const metadata = { title: "Inspections" };

export default async function InspectionsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("inspection.view");
  const params = await searchParams;
  const status = sp(params, "status");
  const property = sp(params, "property");
  const where: Prisma.InspectionWhereInput = { ...propertyScope(ctx), ...(status ? { status } : {}), ...(property ? { propertyId: property } : {}) };
  const [inspections, properties] = await Promise.all([
    ctx.db.inspection.findMany({
      where,
      include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } }, items: { select: { rating: true, repairNeeded: true } } },
      orderBy: [{ scheduledFor: "desc" }],
      take: 300,
    }),
    ctx.db.property.findMany({ where: { archived: false, ...(ctx.propertyIds ? { id: { in: ctx.propertyIds } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader
        title="Inspections"
        description="Condition checks of your buildings, with a repair list from what was found."
        actions={
          <>
            {ctx.can("reports.operational") && properties.length > 0 && (
              <Button asChild variant="outline" size="lg">
                <Link href="/reports?tab=survey">
                  <FileText /> Survey reports
                </Link>
              </Button>
            )}
            {ctx.can("inspection.perform") && (
              <Button asChild size="lg">
                <Link href="/inspections/new">
                  <Plus /> Start inspection
                </Link>
              </Button>
            )}
          </>
        }
      />
      <ListToolbar
        filters={[
          { name: "status", label: "Status", options: INSPECTION_STATUS.list },
          { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
        ]}
      />
      {inspections.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No inspections yet" description="Start an inspection using one of your checklists." />
      ) : (
        <Card className="divide-y py-0">
          {inspections.map((i) => {
            const issues = i.items.filter((x) => x.rating === "POOR" || x.rating === "CRITICAL" || x.repairNeeded).length;
            const rated = i.items.filter((x) => x.rating).length;
            return (
              <Link key={i.id} href={`/inspections/${i.id}`} className="hover:bg-muted/40 flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{i.title}</p>
                  <p className="text-muted-foreground text-sm">
                    {i.property.name}
                    {i.unit ? ` · Unit ${i.unit.unitNumber}` : ""} · {formatDate(i.inspectedAt ?? i.scheduledFor, ctx.org.dateFormat)} · {i.inspectorName}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  {i.status !== "COMPLETED" && i.items.length > 0 && (
                    <span className="text-muted-foreground">
                      {rated}/{i.items.length} checked
                    </span>
                  )}
                  {issues > 0 && <span className="text-warning-foreground">{issues} issues</span>}
                  {i.overallRating && <StatusBadge kind="condition" value={i.overallRating} />}
                  <StatusBadge kind="inspection" value={i.status} />
                </div>
              </Link>
            );
          })}
        </Card>
      )}
    </>
  );
}
