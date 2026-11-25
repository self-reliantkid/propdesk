import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/session";
import { UNIT_STATUS, labelOf } from "@/lib/constants";
import { todayIn, toDateInput } from "@/lib/dates";
import { createLease } from "../actions";
import { LeaseForm } from "../lease-form";

export const metadata = { title: "New lease" };

export default async function NewLease({ searchParams }: { searchParams: Promise<{ tenantId?: string; unitId?: string }> }) {
  const ctx = await requirePagePermission("lease.edit");
  const sp = await searchParams;
  const [tenants, units] = await Promise.all([
    ctx.db.tenant.findMany({ where: { archived: false }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, phone: true } }),
    ctx.db.unit.findMany({ where: { property: { archived: false } }, include: { property: { select: { name: true } } }, orderBy: [{ property: { name: "asc" } }, { unitNumber: "asc" }] }),
  ]);
  if (!tenants.length || !units.length) {
    return (
      <>
        <PageHeader title="New lease" back={{ href: "/leases", label: "All leases" }} />
        <EmptyState
          title={!units.length ? "Add a property with units first" : "Add a tenant first"}
          description="A lease links a tenant to a unit."
          action={<Button asChild size="lg"><Link href={!units.length ? "/properties/new" : "/tenants/new"}>{!units.length ? "Add property" : "Add tenant"}</Link></Button>}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader title="New lease" description="Link a tenant to a unit and set the rent." back={{ href: "/leases", label: "All leases" }} />
      <LeaseForm
        action={createLease}
        currency={ctx.org.currency}
        tenants={tenants.map((t) => ({ value: t.id, label: `${t.fullName} (${t.phone})` }))}
        units={units.map((u) => ({ value: u.id, label: `${u.property.name} · ${u.unitNumber} (${labelOf(UNIT_STATUS, u.status).toLowerCase()})`, rent: u.rentAmount }))}
        defaults={{ tenantId: sp.tenantId, unitId: sp.unitId, startDate: toDateInput(todayIn(ctx.org.timezone)) }}
      />
    </>
  );
}
