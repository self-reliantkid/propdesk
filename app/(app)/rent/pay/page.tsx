import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { requirePagePermission } from "@/lib/session";
import { balancesForLeases } from "@/lib/services/leases";
import { todayIn, toDateInput } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PayForm } from "./pay-form";

export const metadata = { title: "Record payment" };

export default async function PayPage({ searchParams }: { searchParams: Promise<{ tenantId?: string; leaseId?: string }> }) {
  const ctx = await requirePagePermission("rent.record");
  const sp = await searchParams;
  const leases = await ctx.db.lease.findMany({
    where: { OR: [{ status: { in: ["ACTIVE", "UPCOMING"] } }, ...(sp.tenantId ? [{ tenantId: sp.tenantId }] : []), ...(sp.leaseId ? [{ id: sp.leaseId }] : []), { charges: { some: {} } }] },
    include: { tenant: { select: { fullName: true, email: true } }, unit: { include: { property: { select: { name: true } } } } },
    orderBy: [{ tenant: { fullName: "asc" } }, { startDate: "desc" }],
  });
  const today = todayIn(ctx.org.timezone);
  const bal = await balancesForLeases(ctx.db, leases.map((l) => l.id), today);
  // hide finished leases that are settled, unless explicitly requested
  const visible = leases.filter((l) => ["ACTIVE", "UPCOMING"].includes(l.status) || (bal.get(l.id)?.balance ?? 0) !== 0 || l.id === sp.leaseId || l.tenantId === sp.tenantId);
  const defaultLease = sp.leaseId ?? visible.find((l) => l.tenantId === sp.tenantId && (l.status === "ACTIVE" || (bal.get(l.id)?.balance ?? 0) > 0))?.id ?? visible.find((l) => l.tenantId === sp.tenantId)?.id;
  return (
    <>
      <PageHeader title="Record a payment" description="A receipt number is created automatically." back={{ href: "/rent", label: "Rent" }} />
      {visible.length === 0 ? (
        <EmptyState title="No leases to record payments against" description="Create a lease first." />
      ) : (
        <PayForm
          currency={ctx.org.currency}
          today={toDateInput(today)}
          defaultLeaseId={defaultLease}
          leases={visible.map((l) => {
            const b = bal.get(l.id)!;
            return {
              value: l.id,
              label: `${l.tenant.fullName} · ${l.unit.property.name} ${l.unit.unitNumber}${l.status !== "ACTIVE" ? ` (${l.status.toLowerCase()})` : ""} · ${b.balance > 0 ? `owes ${formatMoney(b.balance, ctx.org.currency)}` : b.balance < 0 ? `credit ${formatMoney(-b.balance, ctx.org.currency)}` : "paid up"}`,
              balance: b.balance,
              overdueDays: b.daysOverdue,
              hasEmail: Boolean(l.tenant.email),
            };
          })}
        />
      )}
    </>
  );
}
