import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/session";
import { createTenant } from "../actions";
import { TenantForm } from "../tenant-form";

export const metadata = { title: "Add tenant" };

export default async function NewTenant() {
  await requirePagePermission("tenant.edit");
  return (
    <>
      <PageHeader title="Add a tenant" back={{ href: "/tenants", label: "All tenants" }} />
      <TenantForm action={createTenant} isNew />
    </>
  );
}
