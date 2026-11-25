import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { assertPropertyAccess, requirePagePermission } from "@/lib/session";
import { jobFormData } from "@/lib/services/job-form-data";
import { toDateInput } from "@/lib/dates";
import { updateJobAction } from "../../actions";
import { JobForm } from "../../job-form";

export default async function EditJob({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("maintenance.update");
  const { id } = await params;
  const job = await ctx.db.maintenanceJob.findUnique({ where: { id } });
  if (!job) notFound();
  try {
    assertPropertyAccess(ctx, job.propertyId);
  } catch {
    notFound();
  }
  return (
    <>
      <PageHeader title={`Edit ${job.reference}`} back={{ href: `/maintenance/${id}`, label: job.title }} />
      <JobForm
        action={updateJobAction.bind(null, id)}
        data={await jobFormData(ctx)}
        showCosts={ctx.can("maintenance.costs")}
        currency={ctx.org.currency}
        submitLabel="Save changes"
        job={{ ...job, reportedAt: toDateInput(job.reportedAt), dueDate: toDateInput(job.dueDate) }}
      />
    </>
  );
}
