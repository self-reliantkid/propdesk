"use client";
import { useState } from "react";
import { ActionForm, Field, FormGrid, FormSection, MoneyField, SubmitButton } from "@/components/form";
import { URGENCY } from "@/lib/constants";
import type { ActionState } from "@/lib/actions";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

type Opt = { value: string; label: string };
export type JobFormData = {
  properties: (Opt & { units: Opt[] })[];
  categories: (Opt & { defectTypes: string[] })[];
  contractors: Opt[];
  staff: Opt[];
};
type Job = {
  propertyId?: string; unitId?: string | null; categoryId?: string | null; title?: string; description?: string; defectType?: string | null; location?: string | null;
  urgency?: string; reportedByName?: string | null; reportedAt?: string; contractorId?: string | null; assignedUserId?: string | null;
  estimatedCost?: number | null; quotedCost?: number | null; dueDate?: string;
};

export function JobForm({ action, data, job, showCosts, currency, submitLabel }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; data: JobFormData; job: Job; showCosts: boolean; currency: string; submitLabel: string }) {
  const [propertyId, setPropertyId] = useState(job.propertyId ?? data.properties[0]?.value ?? "");
  const [categoryId, setCategoryId] = useState(job.categoryId ?? "");
  const units = data.properties.find((p) => p.value === propertyId)?.units ?? [];
  const defectTypes = data.categories.find((c) => c.value === categoryId)?.defectTypes ?? [];
  return (
    <ActionForm action={action} className="max-w-3xl" successMessage={null}>
      <FormSection title="What is the problem?">
        <Field name="title" label="Short title" defaultValue={job.title} placeholder="e.g. Leaking pipe under kitchen sink" required />
        <Field name="description" label="Describe the problem" defaultValue={job.description} multiline rows={4} required hint="What did you see? When did it start? Is it getting worse?" />
        <FormGrid>
          <div onChange={(e) => { const t = e.target as unknown as HTMLSelectElement; if (t.name === "categoryId") setCategoryId(t.value); }}>
            <Field name="categoryId" label="Category" options={data.categories} emptyOption="Choose a category…" defaultValue={job.categoryId} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-defectType">Defect type</Label>
            <Input id="f-defectType" name="defectType" list="defect-types" defaultValue={job.defectType ?? ""} placeholder={defectTypes.length ? "Choose or type…" : "Type the defect"} />
            <datalist id="defect-types">
              {defectTypes.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        </FormGrid>
        <Field name="urgency" label="How urgent is it?" options={URGENCY.list.map((u) => ({ ...u, label: { EMERGENCY: "Emergency – danger or serious damage now", HIGH: "High – fix within a few days", MEDIUM: "Medium – fix within 2 weeks", LOW: "Low – when convenient" }[u.value] ?? u.label }))} defaultValue={job.urgency ?? "MEDIUM"} />
      </FormSection>
      <FormSection title="Where?">
        <FormGrid>
          <div onChange={(e) => { const t = e.target as unknown as HTMLSelectElement; if (t.name === "propertyId") setPropertyId(t.value); }}>
            <Field name="propertyId" label="Property" options={data.properties.map(({ value, label }) => ({ value, label }))} defaultValue={propertyId} required />
          </div>
          <Field key={propertyId} name="unitId" label="Unit" options={units} emptyOption="Whole property / common area" defaultValue={job.propertyId === propertyId ? job.unitId : ""} />
        </FormGrid>
        <Field name="location" label="Exact location" defaultValue={job.location} placeholder="e.g. Master bedroom ceiling" />
      </FormSection>
      <FormSection title="Who and when?">
        <FormGrid>
          <Field name="reportedByName" label="Reported by" defaultValue={job.reportedByName} placeholder="Name of tenant or staff" />
          <Field name="reportedAt" label="Date reported" type="date" defaultValue={job.reportedAt} required />
          <Field name="contractorId" label="Assign contractor" options={data.contractors} emptyOption="Not assigned yet" defaultValue={job.contractorId} />
          <Field name="assignedUserId" label="Staff member responsible" options={data.staff} emptyOption="Not assigned" defaultValue={job.assignedUserId} />
          <Field name="dueDate" label="Target completion date" type="date" defaultValue={job.dueDate} />
        </FormGrid>
      </FormSection>
      {showCosts && (
        <FormSection title="Cost" description="The final cost is entered when the job is completed.">
          <FormGrid>
            <MoneyField name="estimatedCost" label="Our estimate" currency={currency} defaultValue={job.estimatedCost} />
            <MoneyField name="quotedCost" label="Contractor's quote" currency={currency} defaultValue={job.quotedCost} />
          </FormGrid>
        </FormSection>
      )}
      <SubmitButton>{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
