"use client";
import { useRef } from "react";
import { ActionForm, Field, FormGrid, FormSection, MoneyField, SubmitButton } from "@/components/form";
import { RENT_FREQUENCIES } from "@/lib/constants";
import type { ActionState } from "@/lib/actions";

export function LeaseForm({
  action,
  tenants,
  units,
  currency,
  defaults,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  tenants: { value: string; label: string }[];
  units: { value: string; label: string; rent: number }[];
  currency: string;
  defaults: { tenantId?: string; unitId?: string; startDate: string };
}) {
  const formRef = useRef<HTMLDivElement>(null);
  const initialUnit = units.find((u) => u.value === defaults.unitId);
  return (
    <ActionForm action={action} className="max-w-3xl" successMessage={null}>
      <div ref={formRef} className="space-y-4">
        <FormSection title="Who and where">
          <Field name="tenantId" label="Tenant" options={tenants} emptyOption="Choose a tenant…" defaultValue={defaults.tenantId} required hint="Not listed? Add the tenant first from the Tenants page." />
          <div
            onChange={(e) => {
              const t = e.target as unknown as HTMLSelectElement;
              if (t.name !== "unitId") return;
              const u = units.find((x) => x.value === t.value);
              const rent = formRef.current?.querySelector<HTMLInputElement>("input[name=rentAmount]");
              if (u && rent && u.rent > 0) rent.value = (u.rent / 100).toFixed(2).replace(/\.00$/, "");
            }}
          >
            <Field name="unitId" label="Unit" options={units.map(({ value, label }) => ({ value, label }))} emptyOption="Choose a unit…" defaultValue={defaults.unitId} required />
          </div>
        </FormSection>
        <FormSection title="Dates">
          <FormGrid>
            <Field name="startDate" label="Start date" type="date" defaultValue={defaults.startDate} required />
            <Field name="endDate" label="End date" type="date" hint="Leave empty for a rolling lease with no fixed end." />
          </FormGrid>
        </FormSection>
        <FormSection title="Rent and deposit" description="Rent is charged automatically at the start of each period. For example, yearly payment of GHS 1,000 a month creates one charge of GHS 12,000 each year.">
          <FormGrid>
            <MoneyField name="rentAmount" label="Rent per month" hint="For weekly leases, enter the weekly rent." currency={currency} defaultValue={initialUnit?.rent || null} required />
            <Field name="frequency" label="How often rent is paid" options={RENT_FREQUENCIES.list} defaultValue="MONTHLY" />
            <MoneyField name="depositAmount" label="Security deposit held" currency={currency} />
            <Field name="advanceMonths" label="Months paid in advance at signing" type="number" min="0" hint="For your records only. Record the actual money as a payment." />
          </FormGrid>
        </FormSection>
        <FormSection title="Notes">
          <Field name="notes" label="Special terms or notes" multiline />
        </FormSection>
        <SubmitButton>Create lease</SubmitButton>
      </div>
    </ActionForm>
  );
}
