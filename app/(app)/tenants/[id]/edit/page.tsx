import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/session";
import { updateTenant } from "../../actions";
import { TenantForm } from "../../tenant-form";

export default async function EditTenant({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("tenant.edit");
  const { id } = await params;
  const tenant = await ctx.db.tenant.findUnique({ where: { id } });
  if (!tenant) notFound();
  return (
    <>
      <PageHeader title={`Edit ${tenant.fullName}`} back={{ href: `/tenants/${id}`, label: tenant.fullName }} />
      <TenantForm action={updateTenant.bind(null, id)} tenant={tenant} />
    </>
  );
}
