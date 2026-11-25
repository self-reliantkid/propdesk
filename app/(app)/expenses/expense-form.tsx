"use client";
import { useState } from "react";
import { ActionForm, Field, FormGrid, FormSection, MoneyField, SubmitButton } from "@/components/form";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import type { ActionState } from "@/lib/actions";

type Opt = { value: string; label: string };
type E = { propertyId?: string; unitId?: string | null; category?: string; description?: string; amount?: number; date?: string; vendor?: string | null; reference?: string | null; paymentMethod?: string | null; notes?: string | null };

export function ExpenseForm({ action, properties, expense, currency, isNew }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; properties: (Opt & { units: Opt[] })[]; expense: E; currency: string; isNew?: boolean }) {
  const [pid, setPid] = useState(expense.propertyId ?? properties[0]?.value);
  return (
    <ActionForm action={action} className="max-w-2xl" successMessage={null}>
      <FormSection title="Expense">
        <FormGrid>
          <Field name="category" label="Type of expense" options={EXPENSE_CATEGORIES.list} defaultValue={expense.category ?? "REPAIR"} />
          <MoneyField name="amount" label="Amount" currency={currency} defaultValue={expense.amount} required />
        </FormGrid>
        <Field name="description" label="Description" defaultValue={expense.description} required placeholder="e.g. Property rate 2026, building insurance" />
        <FormGrid>
          <div onChange={(e) => { const t = e.target as unknown as HTMLSelectElement; if (t.name === "propertyId") setPid(t.value); }}>
            <Field name="propertyId" label="Property" options={properties.map(({ value, label }) => ({ value, label }))} defaultValue={pid} required />
          </div>
          <Field key={pid} name="unitId" label="Unit (optional)" options={properties.find((p) => p.value === pid)?.units ?? []} emptyOption="Whole property" defaultValue={expense.propertyId === pid ? expense.unitId : ""} />
          <Field name="date" label="Date paid" type="date" defaultValue={expense.date} required />
          <Field name="vendor" label="Paid to" defaultValue={expense.vendor} placeholder="e.g. ECG, SIC Insurance" />
          <Field name="paymentMethod" label="Paid by" options={["Cash", "Mobile money", "Bank transfer", "Cheque", "Card"].map((v) => ({ value: v, label: v }))} emptyOption="—" defaultValue={expense.paymentMethod} />
          <Field name="reference" label="Reference / invoice no." defaultValue={expense.reference} />
        </FormGrid>
        <Field name="notes" label="Notes" multiline rows={2} defaultValue={expense.notes} />
        {isNew && <Field name="receipt" label="Receipt (photo or PDF, optional)" type="file" accept="image/*,application/pdf" multiple />}
      </FormSection>
      <SubmitButton>{isNew ? "Save expense" : "Save changes"}</SubmitButton>
    </ActionForm>
  );
}
