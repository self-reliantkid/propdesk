import Link from "next/link";
import { Building2, MapPin, Plus, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission, propertyIdScope, propertyScope } from "@/lib/session";
import { ci, sp, type SearchParams } from "@/lib/query";
import { OPEN_JOB_STATUSES, PROPERTY_TYPES, UNIT_STATUS, labelOf } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Prisma } from "@prisma/client";

export const metadata = { title: "Properties" };

export default async function PropertiesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("property.view");
  const params = await searchParams;
  const view = sp(params, "view") === "units" ? "units" : "properties";
  const q = sp(params, "q").trim();
  const showMoney = ctx.can("rent.view");

  const tabs = (
    <div className="bg-muted mb-4 inline-flex rounded-lg p-1 no-print">
      {(["properties", "units"] as const).map((v) => (
        <Link key={v} href={v === "units" ? "/properties?view=units" : "/properties"} className={cn("rounded-md px-4 py-2 text-sm font-medium", view === v ? "bg-background shadow-sm" : "text-muted-foreground")}>
          {v === "units" ? "All units" : "Properties"}
        </Link>
      ))}
    </div>
  );
  const header = (
    <PageHeader
      title="Properties"
      description="Everything you own, in one list."
      actions={
        ctx.can("property.edit") && (
          <Button asChild size="lg">
            <Link href="/properties/new">
              <Plus /> Add property
            </Link>
          </Button>
        )
      }
    />
  );

  if (view === "units") {
    const status = sp(params, "status");
    const sort = sp(params, "sort") || "property";
    const where: Prisma.UnitWhereInput = {
      ...propertyScope(ctx),
      property: { archived: false },
      ...(status ? { status } : {}),
      ...(q ? { OR: [{ unitNumber: ci(q) }, { property: { name: ci(q) } }, { leases: { some: { status: "ACTIVE", tenant: { fullName: ci(q) } } } }] } : {}),
    };
    const units = await ctx.db.unit.findMany({
      where,
      include: { property: { select: { name: true } }, leases: { where: { status: "ACTIVE" }, include: { tenant: { select: { fullName: true, id: true } } }, take: 1 } },
      orderBy: sort === "rent" ? { rentAmount: "desc" } : sort === "status" ? { status: "asc" } : [{ property: { name: "asc" } }, { unitNumber: "asc" }],
      take: 500,
    });
    return (
      <>
        {header}
        {tabs}
        <ListToolbar
          searchPlaceholder="Search unit, property or tenant"
          filters={[{ name: "status", label: "Status", options: UNIT_STATUS.list }]}
          sorts={[{ value: "property", label: "Property" }, { value: "status", label: "Status" }, ...(showMoney ? [{ value: "rent", label: "Rent (highest)" }] : [])]}
        />
        {units.length === 0 ? (
          <EmptyState icon={Building2} title="No units found" description={q || status ? "Try a different search or filter." : "Add a property and its units first."} />
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Unit</TableHead>
                  <TableHead>Property</TableHead>
                  <TableHead>Status</TableHead>
                  {ctx.can("tenant.view") && <TableHead className="hidden sm:table-cell">Current tenant</TableHead>}
                  {showMoney && <TableHead className="text-right">Rent</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {units.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">
                      <Link className="hover:underline" href={`/properties/${u.propertyId}/units/${u.id}`}>
                        {u.unitNumber}
                      </Link>
                      {u.bedrooms != null && <span className="text-muted-foreground block text-xs">{u.bedrooms} bed</span>}
                    </TableCell>
                    <TableCell>{u.property.name}</TableCell>
                    <TableCell>
                      <StatusBadge kind="unit" value={u.status} />
                    </TableCell>
                    {ctx.can("tenant.view") && (
                      <TableCell className="hidden sm:table-cell">
                        {u.leases[0] ? <Link className="hover:underline" href={`/tenants/${u.leases[0].tenant.id}`}>{u.leases[0].tenant.fullName}</Link> : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                    )}
                    {showMoney && <TableCell className="text-right tabular-nums">{formatMoney(u.rentAmount, ctx.org.currency)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </>
    );
  }

  const type = sp(params, "type");
  const archived = sp(params, "archived") === "yes";
  const sort = sp(params, "sort") || "name";
  const where: Prisma.PropertyWhereInput = {
    ...propertyIdScope(ctx),
    archived,
    ...(type ? { type } : {}),
    ...(q ? { OR: [{ name: ci(q) }, { address: ci(q) }, { city: ci(q) }] } : {}),
  };
  const properties = await ctx.db.property.findMany({
    where,
    include: {
      units: { select: { status: true, rentAmount: true } },
      _count: { select: { maintenanceJobs: { where: { status: { in: OPEN_JOB_STATUSES } } } } },
    },
    orderBy: sort === "newest" ? { createdAt: "desc" } : sort === "units" ? { plannedUnits: "desc" } : { name: "asc" },
  });

  return (
    <>
      {header}
      {tabs}
      <ListToolbar
        searchPlaceholder="Search name, address or town"
        filters={[
          { name: "type", label: "Type", options: PROPERTY_TYPES.list },
          { name: "archived", label: "Archived", options: [{ value: "yes", label: "Show archived only" }] },
        ]}
        sorts={[{ value: "name", label: "Name" }, { value: "newest", label: "Newest" }, { value: "units", label: "Most units" }]}
      />
      {properties.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={q || type ? "No properties match" : "No properties yet"}
          description={q || type ? "Try a different search or filter." : ctx.propertyIds ? "You have not been assigned to any properties yet. Ask the owner." : "Add your first property to get started."}
          action={
            !q && !type && ctx.can("property.edit") && (
              <Button asChild size="lg">
                <Link href="/properties/new">
                  <Plus /> Add property
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {properties.map((p) => {
            const occupied = p.units.filter((u) => u.status === "OCCUPIED").length;
            const expected = p.units.filter((u) => u.status === "OCCUPIED").reduce((s, u) => s + u.rentAmount, 0);
            return (
              <Link key={p.id} href={`/properties/${p.id}`} className="group">
                <Card className="hover:border-primary/50 h-full gap-3 transition-colors">
                  <div className="flex items-start justify-between gap-2 px-5">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold group-hover:underline">{p.name}</h2>
                      <p className="text-muted-foreground flex items-center gap-1 truncate text-sm">
                        <MapPin className="size-3.5 shrink-0" /> {p.address}
                        {p.city ? `, ${p.city}` : ""}
                      </p>
                    </div>
                    <Badge variant="secondary">{labelOf(PROPERTY_TYPES, p.type)}</Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 px-5 text-sm">
                    <div>
                      <p className="text-muted-foreground text-xs">Units</p>
                      <p className="font-semibold">{p.units.length || p.plannedUnits}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">Occupied</p>
                      <p className="font-semibold">
                        {occupied}/{p.units.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">Open repairs</p>
                      <p className={cn("flex items-center gap-1 font-semibold", p._count.maintenanceJobs > 0 && "text-warning-foreground")}>
                        <Wrench className="size-3.5" /> {p._count.maintenanceJobs}
                      </p>
                    </div>
                  </div>
                  {showMoney && p.units.length > 0 && (
                    <p className="text-muted-foreground px-5 text-xs">
                      Rent from occupied units: <span className="text-foreground font-medium">{formatMoney(expected, ctx.org.currency)}</span>
                    </p>
                  )}
                  {p.units.length > 0 && (
                    <div className="mx-5 flex h-2 overflow-hidden rounded-full bg-muted" aria-label={`${occupied} of ${p.units.length} occupied`}>
                      <div className="bg-success" style={{ width: `${(occupied / p.units.length) * 100}%` }} />
                    </div>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
