"use client";
import { CheckboxField, Field, FormGrid, SubmitButton } from "@/components/form";

type C = { name?: string; company?: string | null; trade?: string | null; phone?: string; altPhone?: string | null; email?: string | null; address?: string | null; notes?: string | null; active?: boolean };

export function ContractorFields({ c }: { c?: C }) {
  return (
    <>
      <FormGrid>
        <Field name="name" label="Name" defaultValue={c?.name} required />
        <Field name="company" label="Company" defaultValue={c?.company} />
        <Field name="trade" label="Trade / speciality" defaultValue={c?.trade} placeholder="e.g. Plumber, Electrician, Mason" />
        <Field name="phone" label="Phone" type="tel" defaultValue={c?.phone} required />
        <Field name="altPhone" label="Other phone" type="tel" defaultValue={c?.altPhone} />
        <Field name="email" label="Email" type="email" defaultValue={c?.email} />
      </FormGrid>
      <Field name="address" label="Address" defaultValue={c?.address} />
      <Field name="notes" label="Notes" multiline defaultValue={c?.notes} hint="e.g. reliability, quality of work, rates" />
      <CheckboxField name="active" label="Currently use this contractor" defaultChecked={c?.active ?? true} />
      <SubmitButton>Save contractor</SubmitButton>
    </>
  );
}
