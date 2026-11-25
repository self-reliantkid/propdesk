import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { requirePagePermission } from "@/lib/session";
import { jobFormData } from "@/lib/services/job-form-data";
import { todayIn, toDateInput } from "@/lib/dates";
import { createJobAction } from "../actions";
import { JobForm } from "../job-form";

export const metadata = { title: "Log a repair" };

export default async function NewJob({ searchParams }: { searchParams: Promise<{ propertyId?: string; unitId?: string }> }) {
  const ctx = await requirePagePermission("maintenance.create");
  const sp = await searchParams;
  const data = await jobFormData(ctx);
  return (
    <>
      <PageHeader title="Log a repair" description="Record a problem so it gets fixed and tracked." back={{ href: "/maintenance", label: "Repairs" }} />
      {data.properties.length === 0 ? (
        <EmptyState title="No properties available" description="Add a property first, or ask the owner to assign you to one." />
      ) : (
        <JobForm
          action={createJobAction}
          data={data}
          showCosts={ctx.can("maintenance.costs")}
          currency={ctx.org.currency}
          submitLabel="Log repair"
          job={{ propertyId: sp.propertyId, unitId: sp.unitId, reportedAt: toDateInput(todayIn(ctx.org.timezone)), reportedByName: ctx.user.name }}
        />
      )}
    </>
  );
}
