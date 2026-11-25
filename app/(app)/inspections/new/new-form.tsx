"use client";
import { useState } from "react";
import { ActionForm, Field, FormGrid, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/actions";

type Opt = { value: string; label: string };

export function NewInspectionForm({ action, properties, templates, defaults }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; properties: (Opt & { units: Opt[] })[]; templates: Opt[]; defaults: { propertyId?: string; date: string; inspector: string } }) {
  const [pid, setPid] = useState(defaults.propertyId ?? properties[0].value);
  return (
    <ActionForm action={action} className="max-w-2xl" successMessage={null}>
      <Field name="title" label="Title" defaultValue={`Condition inspection ${defaults.date}`} required />
      <FormGrid>
        <div onChange={(e) => { const t = e.target as unknown as HTMLSelectElement; if (t.name === "propertyId") setPid(t.value); }}>
          <Field name="propertyId" label="Property" options={properties.map(({ value, label }) => ({ value, label }))} defaultValue={pid} required />
        </div>
        <Field key={pid} name="unitId" label="Unit" options={properties.find((p) => p.value === pid)?.units ?? []} emptyOption="Whole property" />
        <Field name="templateId" label="Checklist" options={templates} emptyOption="Blank (add items yourself)" defaultValue={templates[0]?.value} />
        <Field name="scheduledFor" label="Date" type="date" defaultValue={defaults.date} />
      </FormGrid>
      <Field name="inspectorName" label="Inspector" defaultValue={defaults.inspector} />
      <SubmitButton>Start inspection</SubmitButton>
    </ActionForm>
  );
}
