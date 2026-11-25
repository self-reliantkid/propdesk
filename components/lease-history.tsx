import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import type { Ctx } from "@/lib/session";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Prisma } from "@prisma/client";

/** Past and current tenants of a unit or property. */
export async function LeaseHistory({ ctx, where, newLeaseHref, showUnit }: { ctx: Ctx; where: Prisma.LeaseWhereInput; newLeaseHref?: string; showUnit?: boolean }) {
  if (!ctx.can("lease.view")) return null;
  const leases = await ctx.db.lease.findMany({
    where,
    include: { tenant: { select: { id: true, fullName: true } }, unit: { select: { unitNumber: true } } },
    orderBy: { startDate: "desc" },
  });
  const df = ctx.org.dateFormat;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Tenants: current and past</CardTitle>
        {newLeaseHref && ctx.can("lease.edit") && (
          <Button asChild size="sm">
            <Link href={newLeaseHref}>New lease</Link>
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {leases.length === 0 ? (
          <p className="text-muted-foreground text-sm">No leases yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tenant</TableHead>
                {showUnit && <TableHead>Unit</TableHead>}
                <TableHead>Dates</TableHead>
                <TableHead>Status</TableHead>
                {ctx.can("rent.view") && <TableHead className="text-right">Rent</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {leases.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <Link href={`/leases/${l.id}`} className="font-medium hover:underline">
                      {l.tenant.fullName}
                    </Link>
                  </TableCell>
                  {showUnit && <TableCell>{l.unit.unitNumber}</TableCell>}
                  <TableCell className="text-sm">
                    {formatDate(l.startDate, df)} – {l.endDate ? formatDate(l.endDate, df) : "open-ended"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="lease" value={l.status} />
                  </TableCell>
                  {ctx.can("rent.view") && <TableCell className="text-right tabular-nums">{formatMoney(l.rentAmount, ctx.org.currency)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
