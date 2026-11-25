import { FileDown } from "lucide-react";
import type { Ctx } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LedgerTable } from "@/components/ledger-table";
import { buildLedger } from "@/lib/domain/rent";
import { todayIn } from "@/lib/dates";

export async function TenantExtras({ ctx, tenantId }: { ctx: Ctx; tenantId: string }) {
  if (!ctx.can("rent.view")) return null;
  const leases = await ctx.db.lease.findMany({ where: { tenantId }, include: { charges: true, payments: true, unit: { include: { property: { select: { name: true } } } } } });
  if (!leases.length) return null;
  const today = todayIn(ctx.org.timezone);
  const label = new Map(leases.map((l) => [l.id, `${l.unit.property.name} · ${l.unit.unitNumber}`]));
  const entries = buildLedger(
    leases.flatMap((l) => l.charges.map((c) => ({ ...c, leaseId: l.id }))),
    leases.flatMap((l) => l.payments),
    today,
  ).map((e) => ({ ...e, leaseLabel: undefined as string | undefined }));
  // attach lease labels
  const chargeLease = new Map(leases.flatMap((l) => l.charges.map((c) => [c.id, l.id] as const)));
  const payLease = new Map(leases.flatMap((l) => l.payments.map((p) => [p.id, l.id] as const)));
  for (const e of entries) {
    const lid = e.kind === "CHARGE" ? chargeLease.get(e.id!) : payLease.get(e.id!);
    e.leaseLabel = lid ? label.get(lid) : undefined;
  }
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Payment history</CardTitle>
          <CardDescription>All charges and payments for this tenant, newest first.</CardDescription>
        </div>
        <Button asChild variant="outline" size="sm">
          <a href={`/api/statements/${tenantId}`} target="_blank" rel="noreferrer">
            <FileDown /> Statement PDF
          </a>
        </Button>
      </CardHeader>
      <CardContent>
        <LedgerTable entries={entries} currency={ctx.org.currency} dateFormat={ctx.org.dateFormat} showLease={leases.length > 1} />
      </CardContent>
    </Card>
  );
}
