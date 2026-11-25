"use client";
import { ActionForm, Field, FormGrid, FormSection, Hidden, SubmitButton } from "@/components/form";
import { ID_TYPES } from "@/lib/constants";
import type { ActionState } from "@/lib/actions";

type T = Partial<Record<"fullName" | "phone" | "altPhone" | "email" | "idType" | "idNumber" | "occupation" | "employer" | "emergencyName" | "emergencyPhone" | "emergencyRelation" | "notes", string | null>>;

export function TenantForm({ action, tenant, isNew }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; tenant?: T; isNew?: boolean }) {
  const t = tenant ?? {};
  return (
    <ActionForm action={action} className="max-w-3xl" successMessage={null}>
      <FormSection title="Contact details">
        <Field name="fullName" label="Full name" defaultValue={t.fullName} required autoComplete="off" />
        <FormGrid>
          <Field name="phone" label="Phone" type="tel" defaultValue={t.phone} placeholder="024 123 4567" required />
          <Field name="altPhone" label="Other phone" type="tel" defaultValue={t.altPhone} />
          <Field name="email" label="Email" type="email" defaultValue={t.email} hint="Needed for email reminders and receipts." />
          <Field name="occupation" label="Occupation" defaultValue={t.occupation} />
        </FormGrid>
        <Field name="employer" label="Employer / business" defaultValue={t.employer} />
      </FormSection>
      <FormSection title="Identification">
        <FormGrid>
          <Field name="idType" label="ID type" options={ID_TYPES.list} emptyOption="Not recorded" defaultValue={t.idType} />
          <Field name="idNumber" label="ID number" defaultValue={t.idNumber} placeholder="e.g. GHA-123456789-0" />
        </FormGrid>
      </FormSection>
      <FormSection title="Emergency contact">
        <FormGrid cols={3}>
          <Field name="emergencyName" label="Name" defaultValue={t.emergencyName} />
          <Field name="emergencyPhone" label="Phone" type="tel" defaultValue={t.emergencyPhone} />
          <Field name="emergencyRelation" label="Relationship" defaultValue={t.emergencyRelation} placeholder="e.g. Brother" />
        </FormGrid>
      </FormSection>
      <FormSection title="Notes">
        <Field name="notes" label="Notes" multiline defaultValue={t.notes} />
      </FormSection>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SubmitButton name="next" value="">{isNew ? "Save tenant" : "Save changes"}</SubmitButton>
        {isNew && (
          <SubmitButton name="next" value="lease" variant="outline">
            Save and create a lease
          </SubmitButton>
        )}
      </div>
      {!isNew && <Hidden name="next" value="" />}
    </ActionForm>
  );
}
