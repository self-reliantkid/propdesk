"use client";
import { Upload } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { uploadDocuments } from "@/app/actions/documents";
import type { EntityType } from "@/lib/constants";

export function UploadForm({
  entityType,
  entityId,
  kinds,
  revalidate,
}: {
  entityType: EntityType;
  entityId: string;
  kinds: { value: string; label: string }[];
  revalidate: string;
}) {
  return (
    <ActionForm action={uploadDocuments.bind(null, entityType, entityId, revalidate)} resetOnSuccess successMessage={null} className="bg-muted/40 rounded-lg border border-dashed p-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field name="files" label="Choose files" type="file" multiple accept="image/*,application/pdf" hint="Photos (JPG, PNG, HEIC) or PDF, up to 10 MB each." />
        <div className="grid gap-3 sm:grid-cols-2">
          {kinds.length > 1 ? <Field name="kind" label="Type" options={kinds} defaultValue={kinds[0].value} /> : <input type="hidden" name="kind" value={kinds[0].value} />}
          <Field name="caption" label="Caption (optional)" />
        </div>
        <SubmitButton size="default" pendingText="Uploading…">
          <Upload /> Upload
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
