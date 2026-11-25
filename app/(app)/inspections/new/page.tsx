import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { requirePagePermission } from "@/lib/session";
import { jobFormData } from "@/lib/services/job-form-data";
import { todayIn, toDateInput } from "@/lib/dates";
import { createInspection } from "../actions";
import { NewInspectionForm } from "./new-form";

export const metadata = { title: "Start inspection" };

export default async function NewInspection({ searchParams }: { searchParams: Promise<{ propertyId?: string }> }) {
  const ctx = await requirePagePermission("inspection.perform");
  const sp = await searchParams;
  const data = await jobFormData(ctx);
  const templates = await ctx.db.inspectionTemplate.findMany({ where: { active: true }, include: { _count: { select: { items: true } } }, orderBy: { name: "asc" } });
  return (
    <>
      <PageHeader title="Start an inspection" back={{ href: "/inspections", label: "Inspections" }} />
      {data.properties.length === 0 ? (
        <EmptyState title="No properties available" />
      ) : (
        <NewInspectionForm
          action={createInspection}
          properties={data.properties}
          templates={templates.map((t) => ({ value: t.id, label: `${t.name} (${t._count.items} items)` }))}
          defaults={{ propertyId: sp.propertyId, date: toDateInput(todayIn(ctx.org.timezone)), inspector: ctx.user.name }}
        />
      )}
    </>
  );
}
