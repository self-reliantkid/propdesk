import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarX2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { DetailList } from "@/components/detail-list";
import { Documents } from "@/components/documents";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmAction } from "@/components/confirm-action";
import { FormDialog } from "@/components/form-dialog";
import { Field, FormGrid, MoneyField, SubmitButton } from "@/components/form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { requirePagePermission } from "@/lib/session";
import { DEPOSIT_STATUS, RENT_FREQUENCIES, labelOf } from "@/lib/constants";
import { addDays, addMonths, diffDays, formatDate, toDateInput, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { periodAmount } from "@/lib/domain/rent";
import { deleteLease, renewLease, terminateLease, updateLease } from "../actions";
import { LeaseRentSection } from "./rent-section";

export default async function LeasePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("lease.view");
  const { id } = await params;
  const lease = await ctx.db.lease.findUnique({
    where: { id },
    include: {
      tenant: true,
      unit: { include: { property: { select: { id: true, name: true } } } },
      previousLease: { select: { id: true, startDate: true, endDate: true } },
      renewedBy: { select: { id: true, startDate: true } },
      _count: { select: { payments: true } },
    },
  });
  if (!lease) notFound();
  const canEdit = ctx.can("lease.edit");
  const cur = ctx.org.currency;
  const df = ctx.org.dateFormat;
  const today = todayIn(ctx.org.timezone);
  const open = ["ACTIVE", "UPCOMING"].includes(lease.status);
  const daysLeft = lease.endDate ? diffDays(lease.endDate, today) : null;
  const renewStart = lease.endDate ? addDays(lease.endDate, 1) : today;
  const per = lease.frequency === "WEEKLY" ? "week" : "month";

  return (
    <>
      <PageHeader
        back={{ href: "/leases", label: "All leases" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            Lease: {lease.tenant.fullName} <StatusBadge kind="lease" value={lease.status} />
          </span>
        }
        description={
          <>
            <Link href={`/properties/${lease.unit.property.id}/units/${lease.unit.id}`} className="hover:underline">
              {lease.unit.property.name} · Unit {lease.unit.unitNumber}
            </Link>{" "}
            · {formatDate(lease.startDate, df)} – {lease.endDate ? formatDate(lease.endDate, df) : "open-ended"}
          </>
        }
        actions={
          canEdit && (
            <>
              {open && !lease.renewedBy && (
                <FormDialog trigger={<><RefreshCw /> Renew</>} title="Renew this lease" description="Creates a new lease that starts when this one ends. The tenant, unit and deposit carry over." action={renewLease.bind(null, id)} wide>
                  <FormGrid>
                    <Field name="startDate" label="New start date" type="date" defaultValue={toDateInput(renewStart)} required />
                    <Field name="endDate" label="New end date" type="date" defaultValue={toDateInput(addDays(addMonths(renewStart, 12), -1))} />
                    <MoneyField name="rentAmount" label={`New rent per ${per}`} currency={cur} defaultValue={lease.rentAmount} required />
                    <Field name="frequency" label="How often rent is paid" options={RENT_FREQUENCIES.list} defaultValue={lease.frequency} />
                  </FormGrid>
                  <Field name="notes" label="Notes" multiline />
                  <SubmitButton>Renew lease</SubmitButton>
                </FormDialog>
              )}
              {(open || lease.status === "ENDED") && !lease.renewedBy && (
                <FormDialog trigger={<><CalendarX2 /> End lease</>} variant="outline" title="End this lease" description="Use this when the tenant moves out or the lease is terminated early. Rent charges after the end date are removed and the last period is pro-rated." action={terminateLease.bind(null, id)} wide>
                  <FormGrid>
                    <Field name="endDate" label="Last day of the lease" type="date" defaultValue={toDateInput(today)} required />
                    <Field name="depositStatus" label="Deposit" options={DEPOSIT_STATUS.list} defaultValue={lease.depositAmount ? "REFUNDED" : "NONE"} />
                    <MoneyField name="depositRefunded" label="Amount of deposit refunded" currency={cur} defaultValue={lease.depositAmount} />
                  </FormGrid>
                  <Field name="reason" label="Reason" multiline placeholder="e.g. Tenant relocated" />
                  <SubmitButton variant="destructive">End lease</SubmitButton>
                </FormDialog>
              )}
              <FormDialog trigger={<><Pencil /> Edit</>} variant="outline" title="Edit lease" description="Rent changes apply to charges from now on. Past charges are not changed." action={updateLease.bind(null, id)} wide>
                <FormGrid>
                  <Field name="endDate" label="End date" type="date" defaultValue={toDateInput(lease.endDate)} />
                  <MoneyField name="rentAmount" label={`Rent per ${per}`} currency={cur} defaultValue={lease.rentAmount} required />
                  <MoneyField name="depositAmount" label="Deposit held" currency={cur} defaultValue={lease.depositAmount} />
                  <Field name="depositStatus" label="Deposit status" options={DEPOSIT_STATUS.list} defaultValue={lease.depositStatus} />
                  <MoneyField name="depositRefunded" label="Deposit refunded" currency={cur} defaultValue={lease.depositRefunded} />
                </FormGrid>
                <Field name="notes" label="Notes" multiline defaultValue={lease.notes} />
                <SubmitButton>Save changes</SubmitButton>
              </FormDialog>
              {lease._count.payments === 0 && (
                <ConfirmAction action={deleteLease.bind(null, id)} title="Delete this lease?" description="Only leases without payments can be deleted. Use 'End lease' for real move-outs so the history is kept." confirmLabel="Delete" variant="ghost">
                  <Trash2 /> Delete
                </ConfirmAction>
              )}
            </>
          )
        }
      />
      <div className="space-y-4">
        {lease.status === "ACTIVE" && !lease.renewedBy && daysLeft !== null && daysLeft <= 60 && daysLeft >= 0 && (
          <Alert variant="warning">
            <CalendarX2 />
            <div>
              This lease ends in <strong>{daysLeft} days</strong> ({formatDate(lease.endDate, df)}). Renew it or plan the move-out.
            </div>
          </Alert>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Lease terms</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: "Tenant", value: <Link href={`/tenants/${lease.tenant.id}`} className="hover:underline">{lease.tenant.fullName}</Link> },
                { label: "Phone", value: lease.tenant.phone },
                { label: `Rent per ${per}`, value: formatMoney(lease.rentAmount, cur) },
                { label: "Paid", value: `${labelOf(RENT_FREQUENCIES, lease.frequency)} · ${formatMoney(periodAmount(lease.rentAmount, lease.frequency), cur)} each time` },
                { label: "Deposit", value: `${formatMoney(lease.depositAmount, cur)} · ${labelOf(DEPOSIT_STATUS, lease.depositStatus)}${lease.depositRefunded ? ` (${formatMoney(lease.depositRefunded, cur)} refunded)` : ""}` },
                { label: "Paid in advance at signing", value: lease.advanceMonths ? `${lease.advanceMonths} months` : null },
                { label: "Ended early", value: lease.terminatedAt ? `${formatDate(lease.terminatedAt, df)}${lease.terminationReason ? ` — ${lease.terminationReason}` : ""}` : null },
                { label: "Previous lease", value: lease.previousLease ? <Link href={`/leases/${lease.previousLease.id}`} className="hover:underline">{formatDate(lease.previousLease.startDate, df)} – {formatDate(lease.previousLease.endDate, df)}</Link> : null },
                { label: "Renewed by", value: lease.renewedBy ? <Link href={`/leases/${lease.renewedBy.id}`} className="hover:underline">Lease starting {formatDate(lease.renewedBy.startDate, df)}</Link> : null },
              ]}
            />
            {lease.notes && <p className="mt-4 text-sm whitespace-pre-wrap">{lease.notes}</p>}
          </CardContent>
        </Card>
        <LeaseRentSection ctx={ctx} leaseId={id} />
        <Documents ctx={ctx} entityType="LEASE" entityId={id} kinds={["SIGNED_LEASE", "OTHER"]} title="Signed lease & documents" description="Upload the signed agreement (PDF or photos)." revalidate={`/leases/${id}`} canEdit={canEdit} />
      </div>
    </>
  );
}
