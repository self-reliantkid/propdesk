"use client";
import { useState } from "react";
import { ActionForm, CheckboxField, Field, FormGrid, MoneyField, SubmitButton } from "@/components/form";
import { PAYMENT_METHODS } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { recordPaymentAction } from "../actions";

type LeaseOpt = { value: string; label: string; balance: number; overdueDays: number; hasEmail: boolean };

export function PayForm({ leases, defaultLeaseId, today, currency }: { leases: LeaseOpt[]; defaultLeaseId?: string; today: string; currency: string }) {
  const [leaseId, setLeaseId] = useState(defaultLeaseId ?? "");
  const lease = leases.find((l) => l.value === leaseId);
  return (
    <ActionForm action={recordPaymentAction} className="max-w-2xl" successMessage={null}>
      <div onChange={(e) => (e.target as unknown as HTMLSelectElement).name === "leaseId" && setLeaseId((e.target as unknown as HTMLSelectElement).value)}>
        <Field name="leaseId" label="Tenant and unit" options={leases.map(({ value, label }) => ({ value, label }))} emptyOption="Choose who is paying…" defaultValue={defaultLeaseId} required />
      </div>
      {lease && (
        <div className={`rounded-lg border p-3 text-sm ${lease.balance > 0 ? "border-destructive/40 bg-destructive/5" : "bg-success/5 border-success/30"}`}>
          {lease.balance > 0 ? (
            <>
              Owes <strong>{formatMoney(lease.balance, currency)}</strong> now{lease.overdueDays > 0 ? `, oldest unpaid rent is ${lease.overdueDays} days late` : ""}.
            </>
          ) : lease.balance < 0 ? (
            <>Already in credit by <strong>{formatMoney(-lease.balance, currency)}</strong>. Any payment will be kept as advance rent.</>
          ) : (
            <>Fully paid up. Any payment will be kept as advance rent.</>
          )}
        </div>
      )}
      <FormGrid>
        <MoneyField key={leaseId} name="amount" label="Amount received" currency={currency} defaultValue={lease && lease.balance > 0 ? lease.balance : null} required hint="Part payments and advance payments are fine." />
        <Field name="paidAt" label="Date received" type="date" defaultValue={today} required />
        <Field name="method" label="Paid by" options={PAYMENT_METHODS.list} defaultValue="MOBILE_MONEY" />
        <Field name="reference" label="Reference / transaction ID" hint="e.g. Mobile money transaction ID or cheque number" />
      </FormGrid>
      <Field name="notes" label="Notes" multiline rows={2} />
      {lease && (
        <CheckboxField
          name="sendReceipt"
          label={lease.hasEmail ? "Send the receipt to the tenant (email with PDF, plus SMS if set up)" : "Send the tenant a receipt SMS (if SMS is set up)"}
          defaultChecked={lease.hasEmail}
        />
      )}
      <CheckboxField name="confirmDuplicate" label="Record anyway if the reference was used before" />
      <SubmitButton pendingText="Recording…">Record payment</SubmitButton>
    </ActionForm>
  );
}
