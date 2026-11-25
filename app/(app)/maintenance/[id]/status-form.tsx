"use client";
import { useState } from "react";
import { ActionForm, Field, FormGrid, MoneyField, SubmitButton } from "@/components/form";
import { JOB_STATUS } from "@/lib/constants";
import type { ActionState } from "@/lib/actions";

export function StatusForm({
  action,
  current,
  next,
  showCosts,
  currency,
  hasContractor,
  quotedCost,
  actualCost,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  current: string;
  next: string[];
  showCosts: boolean;
  currency: string;
  hasContractor: boolean;
  quotedCost: number | null;
  actualCost: number | null;
}) {
  const [to, setTo] = useState(current);
  const options = [{ value: current, label: `Keep as "${JOB_STATUS.labels[current as keyof typeof JOB_STATUS.labels]}" (just add a note)` }, ...next.map((s) => ({ value: s, label: `Move to: ${JOB_STATUS.labels[s as keyof typeof JOB_STATUS.labels]}` }))];
  return (
    <ActionForm action={action} resetOnSuccess successMessage={null} onSuccess={() => setTo(current)}>
      <div onChange={(e) => { const t = e.target as unknown as HTMLSelectElement; if (t.name === "toStatus") setTo(t.value); }}>
        <Field name="toStatus" label="Status" options={options} defaultValue={current} />
      </div>
      {showCosts && to === "QUOTED" && <MoneyField name="quotedCost" label="Quoted amount" currency={currency} defaultValue={quotedCost} required />}
      {to === "COMPLETED" && (
        <FormGrid>
          {showCosts && <MoneyField name="actualCost" label="Final cost paid" currency={currency} defaultValue={actualCost ?? quotedCost} hint="Added automatically to expenses for this property." />}
          {hasContractor && <Field name="contractorRating" label="Rate the contractor's work" options={[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${"★".repeat(n)}${"☆".repeat(5 - n)} (${n})` }))} emptyOption="No rating" />}
        </FormGrid>
      )}
      <Field name="note" label={to === "COMPLETED" ? "What was done?" : "Note"} multiline rows={2} placeholder={to === current ? "e.g. Contractor visited, waiting for parts" : undefined} />
      <SubmitButton>{to === current ? "Add note" : "Update status"}</SubmitButton>
    </ActionForm>
  );
}
