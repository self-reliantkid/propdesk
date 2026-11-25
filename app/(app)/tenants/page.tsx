import Link from "next/link";
import { Phone, Plus, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { ci, pageOf, sp, type SearchParams } from "@/lib/query";
import { balancesForLeases } from "@/lib/services/leases";
import { todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Prisma } from "@prisma/client";

export const metadata = { title: "Tenants" };

export default async function TenantsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("tenant.view");
  const params = await searchParams;
  const q = sp(params, "q").trim();
  const status = sp(params, "status");
  const sort = sp(params, "sort") || "name";
  const { page, skip, take } = pageOf(params);
  const where: Prisma.TenantWhereInput = {
    archived: status === "archived",
    ...(status === "current" ? { leases: { some: { status: { in: ["ACTIVE", "UPCOMING"] } } } } : {}),
    ...(status === "former" ? { leases: { none: { status: { in: ["ACTIVE", "UPCOMING"] } } } } : {}),
    ...(q ? { OR: [{ fullName: ci(q) }, { phone: { contains: q } }, { email: ci(q) }, { idNumber: ci(q) }] } : {}),
  };
  const [tenants, total] = await Promise.all([
    ctx.db.tenant.findMany({
      where,
      include: { leases: { include: { unit: { include: { property: { select: { name: true } } } } } } },
      orderBy: sort === "newest" ? { createdAt: "desc" } : { fullName: "asc" },
      skip,
      take,
    }),
    ctx.db.tenant.count({ where }),
  ]);
  const showMoney = ctx.can("rent.view");
  const today = todayIn(ctx.org.timezone);
  const balances = showMoney ? await balancesForLeases(ctx.db, tenants.flatMap((t) => t.leases.map((l) => l.id)), today) : new Map();

  return (
    <>
      <PageHeader
        title="Tenants"
        description="Contact details, leases and balances for everyone renting from you."
        actions={
          ctx.can("tenant.edit") && (
            <Button asChild size="lg">
              <Link href="/tenants/new">
                <Plus /> Add tenant
              </Link>
            </Button>
          )
        }
      />
      <ListToolbar
        searchPlaceholder="Search name, phone, email or ID"
        filters={[{ name: "status", label: "Show", options: [{ value: "current", label: "Current tenants" }, { value: "former", label: "Former tenants" }, { value: "archived", label: "Archived" }] }]}
        sorts={[{ value: "name", label: "Name" }, { value: "newest", label: "Newest" }]}
      />
      {tenants.length === 0 ? (
        <EmptyState
          icon={Users}
          title={q || status ? "No tenants match" : "No tenants yet"}
          description={q || status ? "Try a different search or filter." : "Add your tenants, then create a lease to link them to a unit."}
          action={!q && !status && ctx.can("tenant.edit") && <Button asChild size="lg"><Link href="/tenants/new"><Plus /> Add tenant</Link></Button>}
        />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Phone</TableHead>
                <TableHead>Renting</TableHead>
                {showMoney && <TableHead className="text-right">Balance</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {tenants.map((t) => {
                const bal = t.leases.reduce((s, l) => s + (balances.get(l.id)?.balance ?? 0), 0);
                const overdue = Math.max(0, ...t.leases.map((l) => balances.get(l.id)?.daysOverdue ?? 0));
                return (
                  <TableRow key={t.id}>
                    <TableCell>
                      <Link href={`/tenants/${t.id}`} className="font-medium hover:underline">
                        {t.fullName}
                      </Link>
                      <a href={`tel:${t.phone}`} className="text-muted-foreground flex items-center gap-1 text-xs md:hidden">
                        <Phone className="size-3" /> {t.phone}
                      </a>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{t.phone}</TableCell>
                    <TableCell className="text-sm">
                      {t.leases.some((l) => ["ACTIVE", "UPCOMING"].includes(l.status)) ? t.leases.filter((l) => ["ACTIVE", "UPCOMING"].includes(l.status)).map((l) => `${l.unit.property.name} · ${l.unit.unitNumber}`).join(", ") : <span className="text-muted-foreground">No current lease</span>}
                    </TableCell>
                    {showMoney && (
                      <TableCell className="text-right">
                        <span className={bal > 0 ? "text-destructive font-semibold tabular-nums" : "tabular-nums"}>{bal < 0 ? `${formatMoney(-bal, ctx.org.currency)} credit` : formatMoney(bal, ctx.org.currency)}</span>
                        {overdue > 0 && <Badge variant="destructive" className="ml-1">{overdue} days late</Badge>}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pagination page={page} total={total} params={params} />
    </>
  );
}
