import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/session";
import { createProperty } from "../actions";
import { PropertyForm } from "../property-form";

export const metadata = { title: "Add property" };

export default async function NewProperty() {
  const ctx = await requirePagePermission("property.edit");
  return (
    <>
      <PageHeader title="Add a property" back={{ href: "/properties", label: "All properties" }} />
      <PropertyForm action={createProperty} currency={ctx.org.currency} isNew />
    </>
  );
}
