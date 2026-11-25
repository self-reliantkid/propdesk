"use client";
import { Field, FormGrid, MoneyField, SubmitButton } from "@/components/form";
import { UNIT_STATUS } from "@/lib/constants";

export type UnitLike = {
  unitNumber?: string; description?: string | null; size?: number | null; bedrooms?: number | null; bathrooms?: number | null;
  rentAmount?: number; status?: string; notes?: string | null;
};

export function UnitFields({ unit, currency }: { unit?: UnitLike; currency: string }) {
  const u = unit ?? {};
  return (
    <>
      <FormGrid>
        <Field name="unitNumber" label="Unit number or name" defaultValue={u.unitNumber} placeholder="e.g. A2, Shop 3" required />
        <Field name="status" label="Status" options={UNIT_STATUS.list} defaultValue={u.status ?? "VACANT"} />
      </FormGrid>
      <Field name="description" label="Short description" defaultValue={u.description} placeholder="e.g. 2-bedroom flat, ground floor" />
      <FormGrid cols={3}>
        <Field name="bedrooms" label="Bedrooms" type="number" min="0" defaultValue={u.bedrooms} />
        <Field name="bathrooms" label="Bathrooms" type="number" min="0" defaultValue={u.bathrooms} />
        <Field name="size" label="Size (sqm)" inputMode="decimal" defaultValue={u.size} />
      </FormGrid>
      <MoneyField name="rentAmount" label="Standard rent (per month)" currency={currency} defaultValue={u.rentAmount ?? 0} required />
      <Field name="notes" label="Notes" multiline defaultValue={u.notes} />
      <SubmitButton>Save unit</SubmitButton>
    </>
  );
}
