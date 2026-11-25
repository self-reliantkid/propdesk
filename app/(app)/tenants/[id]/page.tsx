import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, FilePlus2, Mail, Pencil, Phone, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { DetailList } from "@/components/detail-list";
import { Documents } from "@/components/documents";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmAction } from "@/components/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { ID_TYPES, RENT_FREQUENCIES, labelOf } from "@/lib/constants";
import { formatDate, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { balancesForLeases } from "@/lib/services/leases";
import { deleteTenant, setTenantArchived } from "../actions";
import { TenantExtras } from "./extras";
import { PortalAccess } from "./portal-access";

export default async function TenantPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("tenant.view");
  const { id } = await params;
  const tenant = await ctx.db.tenant.findUnique({
    where: { id },
    include: { leases: { include: { unit: { include: { property: { select: { id: true, name: true } } } } }, orderBy: { startDate: "desc" } } },
  });
  if (!tenant) notFound();
  const canEdit = ctx.can("tenant.edit");
  const showMoney = ctx.can("rent.view");
  const today = todayIn(ctx.org.timezone);
  const balances = showMoney ? await balancesForLeases(ctx.db, tenant.leases.map((l) => l.id), today) : new Map();
  const total = tenant.leases.reduce((s, l) => s + (balances.get(l.id)?.balance ?? 0), 0);
  const df = ctx.org.dateFormat;
  const cur = ctx.org.currency;

  return (
    <>
      <PageHeader
        back={{ href: "/tenants", label: "All tenants" }}
        title={tenant.fullName}
        description={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <a href={`tel:${tenant.phone}`} className="flex items-center gap-1 hover:underline">
              <Phone className="size-4" /> {tenant.phone}
            </a>
            {tenant.email && (
              <a href={`mailto:${tenant.email}`} className="flex items-center gap-1 hover:underline">
                <Mail className="size-4" /> {tenant.email}
              </a>
            )}
            {tenant.archived && <span className="bg-muted rounded px-2 text-sm">Archived</span>}
          </span>
        }
        actions={
          canEdit && (
            <>
              {ctx.can("lease.edit") && !tenant.archived && (
                <Button asChild>
                  <Link href={`/leases/new?tenantId=${id}`}>
                    <FilePlus2 /> New lease
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link href={`/tenants/${id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
              <ConfirmAction action={setTenantArchived.bind(null, id, !tenant.archived)} title={tenant.archived ? "Restore tenant?" : "Archive tenant?"} description={tenant.archived ? "The tenant will appear in lists again." : "Archived tenants are hidden from lists. Their history is kept."} destructive={false} confirmLabel={tenant.archived ? "Restore" : "Archive"} variant="ghost">
                {tenant.archived ? <ArchiveRestore /> : <Archive />} {tenant.archived ? "Restore" : "Archive"}
              </ConfirmAction>
              {tenant.leases.length === 0 && (
                <ConfirmAction action={deleteTenant.bind(null, id)} title="Delete tenant?" description="This permanently deletes the tenant record." confirmLabel="Delete" variant="ghost">
                  <Trash2 /> Delete
                </ConfirmAction>
              )}
            </>
          )
        }
      />
      <div className="space-y-4">
        {showMoney && tenant.leases.length > 0 && (
          <Card className={total > 0 ? "border-destructive/40" : ""}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-muted-foreground text-sm">{total > 0 ? "Amount owed now" : total < 0 ? "In credit (paid in advance)" : "Balance"}</p>
                <p className={`text-3xl font-bold ${total > 0 ? "text-destructive" : "text-success"}`}>{formatMoney(Math.abs(total), cur)}</p>
              </div>
              {ctx.can("rent.record") && tenant.leases.some((l) => ["ACTIVE", "ENDED", "TERMINATED"].includes(l.status)) && (
                <Button asChild size="lg">
                  <Link href={`/rent/pay?tenantId=${id}`}>Record a payment</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Leases</CardTitle>
          </CardHeader>
          <CardContent>
            {tenant.leases.length === 0 ? (
              <p className="text-muted-foreground text-sm">No leases yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Unit</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Status</TableHead>
                    {showMoney && <TableHead className="text-right">Rent</TableHead>}
                    {showMoney && <TableHead className="text-right">Balance</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tenant.leases.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>
                        <Link href={`/leases/${l.id}`} className="font-medium hover:underline">
                          {l.unit.property.name} · {l.unit.unitNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm">
                        {formatDate(l.startDate, df)} – {l.endDate ? formatDate(l.endDate, df) : "open-ended"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge kind="lease" value={l.status} />
                      </TableCell>
                      {showMoney && (
                        <TableCell className="text-right text-sm tabular-nums">
                          {formatMoney(l.rentAmount, cur)}/{l.frequency === "WEEKLY" ? "week" : "month"}
                          <span className="text-muted-foreground block text-xs">paid {labelOf(RENT_FREQUENCIES, l.frequency).toLowerCase()}</span>
                        </TableCell>
                      )}
                      {showMoney && <TableCell className="text-right tabular-nums">{formatMoney(balances.get(l.id)?.balance ?? 0, cur)}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: "Other phone", value: tenant.altPhone },
                { label: "Occupation", value: tenant.occupation },
                { label: "Employer", value: tenant.employer },
                { label: "ID", value: tenant.idType ? `${labelOf(ID_TYPES, tenant.idType)} ${tenant.idNumber ?? ""}` : tenant.idNumber },
                { label: "Emergency contact", value: tenant.emergencyName ? `${tenant.emergencyName}${tenant.emergencyRelation ? ` (${tenant.emergencyRelation})` : ""}` : null },
                { label: "Emergency phone", value: tenant.emergencyPhone ? <a href={`tel:${tenant.emergencyPhone}`} className="hover:underline">{tenant.emergencyPhone}</a> : null },
              ]}
            />
            {tenant.notes && <p className="mt-4 text-sm whitespace-pre-wrap">{tenant.notes}</p>}
          </CardContent>
        </Card>
        <TenantExtras ctx={ctx} tenantId={id} />
        <PortalAccess ctx={ctx} tenantId={id} email={tenant.email} />
        <Documents ctx={ctx} entityType="TENANT" entityId={id} kinds={["ID_DOCUMENT", "OTHER"]} title="ID and documents" revalidate={`/tenants/${id}`} canEdit={canEdit} />
      </div>
    </>
  );
}
