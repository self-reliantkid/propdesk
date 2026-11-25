import Link from "next/link";
import { AlertTriangle, FileText, Plus, Wrench } from "lucide-react";
import { requireTenant } from "@/lib/session";
import { portalSummary } from "@/lib/portal";
import { formatDate, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHODS, RENT_FREQUENCIES, labelOf } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default async function PortalHome() {
  const ctx = await requireTenant();
  const today = todayIn(ctx.org.timezone);
  const s = await portalSummary(ctx.db, ctx.user.tenantId, today);
  const money = (v: number) => formatMoney(v, ctx.org.currency);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Hello, {s.tenant.fullName.split(" ")[0]}</h1>
        <p className="text-muted-foreground">Your rent, receipts and repair requests.</p>
      </div>
      {ctx.user.mustChangePassword && (
        <Alert variant="warning">
          <AlertTriangle />
          <div>
            <AlertTitle>Please choose your own password</AlertTitle>
            <AlertDescription>
              You signed in with a temporary password. <Link href="/portal/account" className="font-medium underline">Change it now</Link>.
            </AlertDescription>
          </div>
        </Alert>
      )}
      {s.leases.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground py-6 text-sm">You have no current lease with us.</CardContent>
        </Card>
      )}
      {s.leases.map((l) => (
        <Card key={l.id}>
          <CardHeader>
            <CardTitle>
              {l.property}, unit {l.unit}
            </CardTitle>
            <CardDescription>
              {money(l.rentAmount)} {labelOf(RENT_FREQUENCIES, l.frequency).toLowerCase()} · from {formatDate(l.startDate, ctx.org.dateFormat)}
              {l.endDate ? ` to ${formatDate(l.endDate, ctx.org.dateFormat)}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <p className="text-muted-foreground text-sm">{l.balance.balance < 0 ? "In credit" : "You owe"}</p>
              <p className={`text-xl font-bold ${l.balance.overdueAmount > 0 ? "text-destructive" : ""}`}>{money(Math.abs(l.balance.balance))}</p>
              {l.balance.overdueAmount > 0 && <p className="text-destructive text-xs">{l.balance.daysOverdue} days overdue</p>}
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-muted-foreground text-sm">Next rent due</p>
              <p className="text-xl font-bold">{l.balance.nextDue ? money(l.balance.nextDue.amount) : "—"}</p>
              {l.balance.nextDue && <p className="text-muted-foreground text-xs">on {formatDate(l.balance.nextDue.dueDate, ctx.org.dateFormat)}</p>}
            </div>
            <div className="flex items-center rounded-lg border p-3">
              <a href={`/api/statements/${ctx.user.tenantId}`} target="_blank" rel="noreferrer" className="text-primary flex items-center gap-2 text-sm font-medium hover:underline">
                <FileText className="size-4" /> Download my statement
              </a>
            </div>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Wrench className="size-4" /> Repairs
          </CardTitle>
          {s.leases.some((l) => l.status === "ACTIVE") && (
            <Button asChild size="sm">
              <Link href="/portal/repairs/new">
                <Plus /> Report a problem
              </Link>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {s.jobs.length === 0 ? (
            <p className="text-muted-foreground text-sm">You have not reported any repairs.</p>
          ) : (
            <ul className="divide-y">
              {s.jobs.map((j) => (
                <li key={j.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <Link href={`/portal/repairs/${j.id}`} className="block truncate text-sm font-medium hover:underline">
                      {j.reference} · {j.title}
                    </Link>
                    <p className="text-muted-foreground text-xs">Reported {formatDate(j.reportedAt, ctx.org.dateFormat)}</p>
                  </div>
                  <StatusBadge kind="job" value={j.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payments and receipts</CardTitle>
        </CardHeader>
        <CardContent>
          {s.payments.length === 0 ? (
            <p className="text-muted-foreground text-sm">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {s.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">{money(p.amount)}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatDate(p.paidAt, ctx.org.dateFormat)} · {labelOf(PAYMENT_METHODS, p.method)}
                    </p>
                  </div>
                  <a href={`/api/receipts/${p.id}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    Receipt {p.receiptNo}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <p className="text-muted-foreground text-center text-xs">Questions about your rent or a repair? Contact {ctx.org.name}.</p>
    </div>
  );
}
