import Link from "next/link";
import { FileSignature, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { ci, pageOf, sp, type SearchParams } from "@/lib/query";
import { LEASE_STATUS, RENT_FREQUENCIES, labelOf } from "@/lib/constants";
import { addDays, diffDays, formatDate, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export const metadata = { title: "Leases" };

export default async function LeasesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("lease.view");
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const status = sp(params, "status");
  const property = sp(params, "property");
  const sort = sp(params, "sort") || "end";
  const { page, skip, take } = pageOf(params);
  const today = todayIn(ctx.org.timezone);
  const leadDays = (await prisma.organization.findUnique({ where: { id: ctx.orgId }, select: { leaseExpiryDays: true } }))?.leaseExpiryDays ?? 60;

  const where: Prisma.LeaseWhereInput = {
    ...(status === "EXPIRING"
      ? { status: "ACTIVE", endDate: { gte: today, lte: addDays(today, leadDays) }, renewedBy: null }
      : status
        ? { status }
        : { status: { in: ["ACTIVE", "UPCOMING"] } }),
    ...(property ? { unit: { propertyId: property } } : {}),
    ...(q ? { OR: [{ tenant: { fullName: ci(q) } }, { unit: { unitNumber: ci(q) } }, { unit: { property: { name: ci(q) } } }] } : {}),
  };
  const [leases, total, properties] = await Promise.all([
    ctx.db.lease.findMany({
      where,
      include: { tenant: { select: { id: true, fullName: true } }, unit: { include: { property: { select: { name: true } } } } },
      orderBy: sort === "start" ? { startDate: "desc" } : sort === "rent" ? { rentAmount: "desc" } : [{ endDate: { sort: "asc", nulls: "last" } }],
      skip,
      take,
    }),
    ctx.db.lease.count({ where }),
    ctx.db.property.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <PageHeader
        title="Leases"
        description="Who rents which unit, for how long and at what rent."
        actions={
          ctx.can("lease.edit") && (
            <Button asChild size="lg">
              <Link href="/leases/new">
                <Plus /> New lease
              </Link>
            </Button>
          )
        }
      />
      <ListToolbar
        searchPlaceholder="Search tenant, unit or property"
        filters={[
          { name: "status", label: "Status", options: [{ value: "EXPIRING", label: `Ending in next ${leadDays} days` }, ...LEASE_STATUS.list] },
          { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
        ]}
        sorts={[{ value: "end", label: "Ending soonest" }, { value: "start", label: "Newest" }, { value: "rent", label: "Rent (highest)" }]}
      />
      {!status && !q && <p className="text-muted-foreground -mt-2 mb-3 text-sm">Showing current and upcoming leases. Use the Status filter to see past leases.</p>}
      {leases.length === 0 ? (
        <EmptyState icon={FileSignature} title="No leases found" description={q || status ? "Try a different search or filter." : "Create a lease to link a tenant to a unit."} />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tenant</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="hidden md:table-cell">Dates</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Rent</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leases.map((l) => {
                const left = l.endDate ? diffDays(l.endDate, today) : null;
                return (
                  <TableRow key={l.id}>
                    <TableCell>
                      <Link href={`/leases/${l.id}`} className="font-medium hover:underline">
                        {l.tenant.fullName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm">
                      {l.unit.property.name} · {l.unit.unitNumber}
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      {formatDate(l.startDate, ctx.org.dateFormat)} – {l.endDate ? formatDate(l.endDate, ctx.org.dateFormat) : "open-ended"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="lease" value={l.status} />
                      {l.status === "ACTIVE" && left !== null && left >= 0 && left <= leadDays && (
                        <Badge variant="warning" className="ml-1">
                          ends in {left} days
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right text-sm tabular-nums sm:table-cell">
                      {formatMoney(l.rentAmount, ctx.org.currency)}/{l.frequency === "WEEKLY" ? "wk" : "mo"}
                      <span className="text-muted-foreground block text-xs">{labelOf(RENT_FREQUENCIES, l.frequency)}</span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pagination page={page} total={total} params={params} />
    </>
  );
}
