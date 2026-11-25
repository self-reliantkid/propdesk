import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Printer, Ban, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { DetailList } from "@/components/detail-list";
import { FormDialog } from "@/components/form-dialog";
import { Field, SubmitButton } from "@/components/form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requirePagePermission } from "@/lib/session";
import { PAYMENT_METHODS, labelOf } from "@/lib/constants";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { leaseBalance } from "@/lib/services/leases";
import { voidPayment } from "../../actions";

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("rent.view");
  const { id } = await params;
  const p = await ctx.db.payment.findUnique({
    where: { id },
    include: { tenant: true, recordedBy: { select: { name: true } }, lease: { include: { unit: { include: { property: true } } } } },
  });
  if (!p) notFound();
  const cur = ctx.org.currency;
  const bal = await leaseBalance(ctx.db, p.leaseId, todayIn(ctx.org.timezone));
  return (
    <>
      <PageHeader
        back={{ href: `/tenants/${p.tenantId}`, label: p.tenant.fullName }}
        title={`Receipt ${p.receiptNo}`}
        description={`${formatMoney(p.amount, cur)} from ${p.tenant.fullName} on ${formatDate(p.paidAt, ctx.org.dateFormat)}`}
        actions={
          <>
            <Button asChild size="lg">
              <a href={`/api/receipts/${id}`} target="_blank" rel="noreferrer">
                <Printer /> Print receipt
              </a>
            </Button>
            <Button asChild variant="outline" size="lg">
              <a href={`/api/receipts/${id}?download=1`}>
                <Download /> Download PDF
              </a>
            </Button>
            {ctx.can("rent.record") && (
              <Button asChild variant="outline" size="lg">
                <Link href="/rent/pay">
                  <Plus /> Record another
                </Link>
              </Button>
            )}
          </>
        }
      />
      <div className="max-w-3xl space-y-4">
        {p.voided && (
          <Alert variant="destructive">
            <Ban />
            <div>This payment was cancelled: {p.voidReason}</div>
          </Alert>
        )}
        <Card>
          <CardContent>
            <DetailList
              items={[
                { label: "Amount", value: <span className="text-lg font-bold">{formatMoney(p.amount, cur)}</span> },
                { label: "Date received", value: formatDate(p.paidAt, ctx.org.dateFormat) },
                { label: "Tenant", value: <Link className="hover:underline" href={`/tenants/${p.tenantId}`}>{p.tenant.fullName}</Link> },
                { label: "Unit", value: <Link className="hover:underline" href={`/leases/${p.leaseId}`}>{p.lease.unit.property.name} · {p.lease.unit.unitNumber}</Link> },
                { label: "Method", value: labelOf(PAYMENT_METHODS, p.method) },
                { label: "Reference", value: p.reference },
                { label: "Recorded by", value: `${p.recordedBy?.name ?? "—"} · ${formatDateTime(p.createdAt, ctx.org.timezone)}` },
                { label: "Lease balance now", value: bal.balance > 0 ? <span className="text-destructive font-semibold">{formatMoney(bal.balance, cur)} owed</span> : bal.balance < 0 ? `${formatMoney(-bal.balance, cur)} in credit` : "Paid up" },
              ]}
            />
            {p.notes && <p className="mt-4 text-sm">{p.notes}</p>}
          </CardContent>
        </Card>
        {!p.voided && ctx.can("rent.void") && (
          <FormDialog trigger={<><Ban /> Cancel this payment</>} variant="ghost" title="Cancel this payment?" description="Use this only if the payment was recorded by mistake or bounced. The receipt stays in the records marked as cancelled." action={voidPayment.bind(null, id)}>
            <Field name="reason" label="Reason" required placeholder="e.g. Cheque bounced" />
            <SubmitButton variant="destructive">Cancel payment</SubmitButton>
          </FormDialog>
        )}
      </div>
    </>
  );
}
