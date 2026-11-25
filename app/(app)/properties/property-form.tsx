"use client";
import { ActionForm, CheckboxField, Field, FormGrid, FormSection, MoneyField, SubmitButton } from "@/components/form";
import { PROPERTY_TYPES } from "@/lib/constants";
import { toDateInput } from "@/lib/dates";
import type { ActionState } from "@/lib/actions";

type P = {
  name?: string; address?: string; city?: string | null; region?: string | null; gpsAddress?: string | null; type?: string; plannedUnits?: number;
  size?: number | null; sizeUnit?: string; yearBuilt?: number | null; purchaseDate?: Date | null; purchasePrice?: number | null;
  insuranceProvider?: string | null; insurancePolicyNo?: string | null; insuranceRenewalDate?: Date | null; notes?: string | null;
};

export function PropertyForm({ action, property, currency, isNew }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; property?: P; currency: string; isNew?: boolean }) {
  const p = property ?? {};
  return (
    <ActionForm action={action} className="max-w-3xl" successMessage={null}>
      <FormSection title="Basic details">
        <Field name="name" label="Property name" defaultValue={p.name} placeholder="e.g. Palm Court Apartments" required />
        <Field name="address" label="Address" defaultValue={p.address} placeholder="House number, street, area" required />
        <FormGrid cols={3}>
          <Field name="city" label="Town / city" defaultValue={p.city} />
          <Field name="region" label="Region" defaultValue={p.region} />
          <Field name="gpsAddress" label="GPS address" defaultValue={p.gpsAddress} placeholder="e.g. GA-123-4567" />
        </FormGrid>
        <FormGrid cols={3}>
          <Field name="type" label="Property type" options={PROPERTY_TYPES.list} defaultValue={p.type ?? "APARTMENT_BLOCK"} />
          <Field name="plannedUnits" label="Number of units" type="number" min="1" defaultValue={p.plannedUnits ?? 1} hint="Flats, rooms, shops or plots" />
          <Field name="yearBuilt" label="Year built" type="number" defaultValue={p.yearBuilt} />
        </FormGrid>
        <FormGrid>
          <Field name="size" label="Size" inputMode="decimal" defaultValue={p.size} />
          <Field name="sizeUnit" label="Size unit" options={[{ value: "sqm", label: "Square metres" }, { value: "sqft", label: "Square feet" }, { value: "acres", label: "Acres" }, { value: "plots", label: "Plots" }, { value: "hectares", label: "Hectares" }]} defaultValue={p.sizeUnit ?? "sqm"} />
        </FormGrid>
        {isNew && (
          <div className="space-y-3">
            <CheckboxField name="createUnits" label="Create the units for me now" hint="Units will be numbered 1, 2, 3… You can rename them later." defaultChecked />
            <MoneyField name="defaultRent" label="Default monthly rent per unit (optional)" currency={currency} />
          </div>
        )}
      </FormSection>
      <FormSection title="Purchase details">
        <FormGrid>
          <Field name="purchaseDate" label="Purchase date" type="date" defaultValue={toDateInput(p.purchaseDate)} />
          <MoneyField name="purchasePrice" label="Purchase price" currency={currency} defaultValue={p.purchasePrice} />
        </FormGrid>
      </FormSection>
      <FormSection title="Insurance" description="We'll remind you before the renewal date.">
        <FormGrid cols={3}>
          <Field name="insuranceProvider" label="Insurer" defaultValue={p.insuranceProvider} />
          <Field name="insurancePolicyNo" label="Policy number" defaultValue={p.insurancePolicyNo} />
          <Field name="insuranceRenewalDate" label="Renewal date" type="date" defaultValue={toDateInput(p.insuranceRenewalDate)} />
        </FormGrid>
      </FormSection>
      <FormSection title="Notes">
        <Field name="notes" label="Notes" multiline rows={4} defaultValue={p.notes} />
      </FormSection>
      <SubmitButton>{isNew ? "Add property" : "Save changes"}</SubmitButton>
    </ActionForm>
  );
}
