import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import type { Ctx } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/stat-card";
import { FormDialog } from "@/components/form-dialog";
import { Field, FormGrid, MoneyField, SubmitButton } from "@/components/form";
import { LedgerTable } from "@/components/ledger-table";
import { buildLedger, summarizeBalance } from "@/lib/domain/rent";
import { formatDate, todayIn, toDateInput } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { CHARGE_TYPES } from "@/lib/constants";
import { addCharge } from "@/app/(app)/rent/actions";

export async function LeaseRentSection({ ctx, leaseId }: { ctx: Ctx; leaseId: string }) {
  if (!ctx.can("rent.view")) return null;
  const [charges, payments] = await Promise.all([ctx.db.charge.findMany({ where: { leaseId } }), ctx.db.payment.findMany({ where: { leaseId } })]);
  const today = todayIn(ctx.org.timezone);
  const s = summarizeBalance(charges, payments, today);
  const cur = ctx.org.currency;
  const ledger = buildLedger(charges, payments, today);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={s.balance < 0 ? "In credit" : "Owed now"} value={formatMoney(Math.abs(s.balance), cur)} tone={s.balance > 0 ? "bad" : "good"} icon={Wallet} />
        <StatCard label="Days late" value={s.daysOverdue || "—"} tone={s.daysOverdue ? "bad" : "good"} sub={s.oldestUnpaidDue ? `Since ${formatDate(s.oldestUnpaidDue, ctx.org.dateFormat)}` : "Nothing late"} />
        <StatCard label="Total paid" value={formatMoney(s.totalPaid, cur)} />
        <StatCard label="Next due" value={s.nextDue ? formatMoney(s.nextDue.amount, cur) : "—"} sub={s.nextDue ? formatDate(s.nextDue.dueDate, ctx.org.dateFormat) : undefined} />
      </div>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Rent statement</CardTitle>
            <CardDescription>Charges are created automatically on each due date. Payments are applied to the oldest charge first.</CardDescription>
          </div>
          <div className="flex gap-2">
            {ctx.can("rent.record") && (
              <>
                <FormDialog trigger={<><Plus /> Add charge</>} variant="outline" size="sm" title="Add a charge" description="For late fees, utility bills or other amounts the tenant owes." action={addCharge.bind(null, leaseId)}>
                  <FormGrid>
                    <Field name="type" label="Type" options={CHARGE_TYPES.list.filter((c) => c.value !== "RENT")} defaultValue="OTHER" />
                    <MoneyField name="amount" label="Amount" currency={cur} required />
                  </FormGrid>
                  <Field name="description" label="Description" required placeholder="e.g. Water bill October" />
                  <Field name="dueDate" label="Due date" type="date" defaultValue={toDateInput(today)} required />
                  <SubmitButton>Add charge</SubmitButton>
                </FormDialog>
                <Button asChild size="sm">
                  <Link href={`/rent/pay?leaseId=${leaseId}`}>Record payment</Link>
                </Button>
              </>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <LedgerTable entries={ledger} currency={cur} dateFormat={ctx.org.dateFormat} canDeleteCharges={ctx.can("rent.void")} />
        </CardContent>
      </Card>
    </>
  );
}
