import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, Building2, Pencil, Plus, Trash2, Zap } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { DetailList } from "@/components/detail-list";
import { Documents } from "@/components/documents";
import { StatusBadge } from "@/components/status-badge";
import { StatCard } from "@/components/stat-card";
import { ConfirmAction } from "@/components/confirm-action";
import { FormDialog } from "@/components/form-dialog";
import { Field, FormGrid, SubmitButton } from "@/components/form";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { assertPropertyAccess, requirePagePermission } from "@/lib/session";
import { PROPERTY_TYPES, UTILITIES, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { addUtilityAccount, deleteProperty, deleteUtilityAccount, saveUnit, setPropertyArchived } from "../actions";
import { UnitFields } from "../unit-fields";
import { PropertyExtraTabs, PropertyExtraTriggers, PropertyStats } from "./extras";

export default async function PropertyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const ctx = await requirePagePermission("property.view");
  const { id } = await params;
  const { tab } = await searchParams;
  const property = await ctx.db.property.findUnique({
    where: { id },
    include: {
      units: {
        orderBy: { unitNumber: "asc" },
        include: { leases: { where: { status: "ACTIVE" }, include: { tenant: { select: { id: true, fullName: true } } }, take: 1 } },
      },
      utilityAccounts: { include: { unit: { select: { unitNumber: true } } }, orderBy: { utility: "asc" } },
    },
  });
  if (!property) notFound();
  try {
    assertPropertyAccess(ctx, id);
  } catch {
    notFound();
  }
  const canEdit = ctx.can("property.edit");
  const showMoney = ctx.can("rent.view");
  const occupied = property.units.filter((u) => u.status === "OCCUPIED").length;
  const df = ctx.org.dateFormat;
  const cur = ctx.org.currency;

  return (
    <>
      <PageHeader
        back={{ href: "/properties", label: "All properties" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {property.name} {property.archived && <span className="bg-muted rounded px-2 py-0.5 text-sm font-medium">Archived</span>}
          </span>
        }
        description={`${property.address}${property.city ? `, ${property.city}` : ""} · ${labelOf(PROPERTY_TYPES, property.type)}`}
        actions={
          canEdit && (
            <>
              <Button asChild variant="outline">
                <Link href={`/properties/${id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
              <ConfirmAction
                action={setPropertyArchived.bind(null, id, !property.archived)}
                title={property.archived ? "Restore this property?" : "Archive this property?"}
                description={property.archived ? "It will appear in lists again." : "It will be hidden from lists and reminders, but all history is kept. You can restore it later."}
                destructive={false}
                confirmLabel={property.archived ? "Restore" : "Archive"}
              >
                {property.archived ? <ArchiveRestore /> : <Archive />} {property.archived ? "Restore" : "Archive"}
              </ConfirmAction>
              {ctx.can("property.delete") && (
                <ConfirmAction action={deleteProperty.bind(null, id)} title="Delete this property?" description="This permanently deletes the property, its units, photos and repair records. Properties with leases cannot be deleted; archive them instead." confirmLabel="Delete permanently" variant="ghost">
                  <Trash2 /> Delete
                </ConfirmAction>
              )}
            </>
          )
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Units" value={property.units.length} sub={`${property.plannedUnits} planned`} icon={Building2} />
        <StatCard label="Occupancy" value={property.units.length ? `${Math.round((occupied / property.units.length) * 100)}%` : "—"} sub={`${occupied} occupied · ${property.units.filter((u) => u.status === "VACANT").length} vacant`} tone={occupied === property.units.length ? "good" : "warn"} />
        <PropertyStats ctx={ctx} propertyId={id} />
      </div>

      <Tabs defaultValue={tab ?? "overview"}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="units">Units ({property.units.length})</TabsTrigger>
          <PropertyExtraTriggers ctx={ctx} />
          <TabsTrigger value="photos">Photos &amp; files</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  { label: "Type", value: labelOf(PROPERTY_TYPES, property.type) },
                  { label: "Address", value: [property.address, property.city, property.region].filter(Boolean).join(", ") },
                  { label: "GPS address", value: property.gpsAddress },
                  { label: "Size", value: property.size ? `${property.size.toLocaleString()} ${property.sizeUnit}` : null },
                  { label: "Year built", value: property.yearBuilt },
                  { label: "Number of units", value: property.plannedUnits },
                  ...(showMoney
                    ? [
                        { label: "Purchase date", value: formatDate(property.purchaseDate, df) },
                        { label: "Purchase price", value: property.purchasePrice != null ? formatMoney(property.purchasePrice, cur) : null },
                      ]
                    : []),
                  { label: "Insurer", value: property.insuranceProvider },
                  { label: "Policy number", value: property.insurancePolicyNo },
                  { label: "Insurance renewal", value: formatDate(property.insuranceRenewalDate, df) },
                ]}
              />
              {property.notes && <p className="mt-4 text-sm whitespace-pre-wrap">{property.notes}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Zap className="size-4" /> Utility accounts
              </CardTitle>
              {canEdit && (
                <FormDialog trigger={<><Plus /> Add</>} size="sm" variant="outline" title="Add a utility account" action={addUtilityAccount.bind(null, id)}>
                  <FormGrid>
                    <Field name="utility" label="Utility" options={UTILITIES.list} defaultValue="ELECTRICITY" />
                    <Field name="provider" label="Provider" placeholder="e.g. ECG, GWCL" />
                    <Field name="accountNumber" label="Account number" required />
                    <Field name="meterNumber" label="Meter number" />
                  </FormGrid>
                  <Field name="unitId" label="For unit (optional)" options={property.units.map((u) => ({ value: u.id, label: u.unitNumber }))} emptyOption="Whole property" />
                  <Field name="notes" label="Notes" />
                  <SubmitButton>Add account</SubmitButton>
                </FormDialog>
              )}
            </CardHeader>
            <CardContent>
              {property.utilityAccounts.length === 0 ? (
                <p className="text-muted-foreground text-sm">No utility accounts recorded.</p>
              ) : (
                <ul className="divide-y">
                  {property.utilityAccounts.map((u) => (
                    <li key={u.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <div>
                        <span className="font-medium">{labelOf(UTILITIES, u.utility)}</span>
                        {u.provider && <span className="text-muted-foreground"> · {u.provider}</span>}
                        <span className="block">
                          Account <span className="font-mono">{u.accountNumber}</span>
                          {u.meterNumber && <> · Meter <span className="font-mono">{u.meterNumber}</span></>}
                          {u.unit && <> · Unit {u.unit.unitNumber}</>}
                        </span>
                      </div>
                      {canEdit && (
                        <ConfirmAction action={deleteUtilityAccount.bind(null, u.id)} title="Remove this utility account?" description="This removes the record only." confirmLabel="Remove" variant="ghost" size="icon">
                          <Trash2 className="size-4" />
                          <span className="sr-only">Remove</span>
                        </ConfirmAction>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="units" className="space-y-3">
          {canEdit && (
            <div className="flex justify-end">
              <FormDialog trigger={<><Plus /> Add unit</>} title="Add a unit" action={saveUnit.bind(null, id, null)} wide>
                <UnitFields currency={cur} />
              </FormDialog>
            </div>
          )}
          {property.units.length === 0 ? (
            <EmptyState icon={Building2} title="No units yet" description="Add the flats, rooms, shops or plots in this property." />
          ) : (
            <Card className="py-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Unit</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Details</TableHead>
                    {ctx.can("tenant.view") && <TableHead>Tenant</TableHead>}
                    {showMoney && <TableHead className="text-right">Rent</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {property.units.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">
                        <Link href={`/properties/${id}/units/${u.id}`} className="hover:underline">
                          {u.unitNumber}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <StatusBadge kind="unit" value={u.status} />
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden text-sm sm:table-cell">
                        {[u.description, u.bedrooms != null ? `${u.bedrooms} bed` : null, u.size ? `${u.size} sqm` : null].filter(Boolean).join(" · ") || "—"}
                      </TableCell>
                      {ctx.can("tenant.view") && (
                        <TableCell>{u.leases[0] ? <Link href={`/tenants/${u.leases[0].tenant.id}`} className="hover:underline">{u.leases[0].tenant.fullName}</Link> : <span className="text-muted-foreground">—</span>}</TableCell>
                      )}
                      {showMoney && <TableCell className="text-right tabular-nums">{formatMoney(u.rentAmount, cur)}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <PropertyExtraTabs ctx={ctx} propertyId={id} />

        <TabsContent value="photos">
          <Documents ctx={ctx} entityType="PROPERTY" entityId={id} kinds={["PHOTO", "OTHER", "RECEIPT"]} revalidate={`/properties/${id}`} canEdit={canEdit} />
        </TabsContent>
      </Tabs>
    </>
  );
}
