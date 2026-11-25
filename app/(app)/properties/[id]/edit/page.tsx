import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/session";
import { updateProperty } from "../../actions";
import { PropertyForm } from "../../property-form";

export const metadata = { title: "Edit property" };

export default async function EditProperty({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("property.edit");
  const { id } = await params;
  const property = await ctx.db.property.findUnique({ where: { id } });
  if (!property) notFound();
  return (
    <>
      <PageHeader title={`Edit ${property.name}`} back={{ href: `/properties/${id}`, label: property.name }} />
      <PropertyForm action={updateProperty.bind(null, id)} property={property} currency={ctx.org.currency} />
    </>
  );
}
