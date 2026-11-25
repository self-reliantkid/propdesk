import { notFound } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { DetailList } from "@/components/detail-list";
import { Documents } from "@/components/documents";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmAction } from "@/components/confirm-action";
import { FormDialog } from "@/components/form-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { assertPropertyAccess, requirePagePermission } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { deleteUnit, saveUnit } from "../../../actions";
import { UnitFields } from "../../../unit-fields";
import { UnitExtras } from "./extras";

export default async function UnitPage({ params }: { params: Promise<{ id: string; unitId: string }> }) {
  const ctx = await requirePagePermission("property.view");
  const { id, unitId } = await params;
  const unit = await ctx.db.unit.findUnique({ where: { id: unitId }, include: { property: true } });
  if (!unit || unit.propertyId !== id) notFound();
  try {
    assertPropertyAccess(ctx, id);
  } catch {
    notFound();
  }
  const canEdit = ctx.can("property.edit");
  return (
    <>
      <PageHeader
        back={{ href: `/properties/${id}?tab=units`, label: unit.property.name }}
        title={`Unit ${unit.unitNumber}`}
        description={<span className="flex items-center gap-2">{unit.property.name} <StatusBadge kind="unit" value={unit.status} /></span>}
        actions={
          canEdit && (
            <>
              <FormDialog trigger={<><Pencil /> Edit unit</>} variant="outline" title={`Edit unit ${unit.unitNumber}`} action={saveUnit.bind(null, id, unitId)} wide>
                <UnitFields unit={unit} currency={ctx.org.currency} />
              </FormDialog>
              <ConfirmAction action={deleteUnit.bind(null, unitId)} title="Delete this unit?" description="Units with lease history cannot be deleted." confirmLabel="Delete" variant="ghost">
                <Trash2 /> Delete
              </ConfirmAction>
            </>
          )
        }
      />
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Unit details</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: "Description", value: unit.description },
                { label: "Bedrooms", value: unit.bedrooms },
                { label: "Bathrooms", value: unit.bathrooms },
                { label: "Size", value: unit.size ? `${unit.size} sqm` : null },
                ...(ctx.can("rent.view") ? [{ label: "Standard rent", value: formatMoney(unit.rentAmount, ctx.org.currency) }] : []),
              ]}
            />
            {unit.notes && <p className="mt-4 text-sm whitespace-pre-wrap">{unit.notes}</p>}
          </CardContent>
        </Card>
        <UnitExtras ctx={ctx} unitId={unitId} propertyId={id} />
        <Documents ctx={ctx} entityType="UNIT" entityId={unitId} kinds={["PHOTO", "OTHER"]} revalidate={`/properties/${id}/units/${unitId}`} canEdit={canEdit} />
      </div>
    </>
  );
}
