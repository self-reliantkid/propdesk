import Link from "next/link";
import { Trash2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmAction } from "@/components/confirm-action";
import type { LedgerEntry } from "@/lib/domain/rent";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deleteCharge } from "@/app/(app)/rent/actions";

export function LedgerTable({ entries, currency, dateFormat, canDeleteCharges, showLease }: { entries: (LedgerEntry & { leaseLabel?: string })[]; currency: string; dateFormat: string; canDeleteCharges?: boolean; showLease?: boolean }) {
  if (!entries.length) return <p className="text-muted-foreground text-sm">No charges or payments yet.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Description</TableHead>
          <TableHead className="text-right">Charged</TableHead>
          <TableHead className="text-right">Paid</TableHead>
          <TableHead className="text-right">Balance</TableHead>
          {canDeleteCharges && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {[...entries].reverse().map((e, i) => (
          <TableRow key={`${e.kind}-${e.id ?? i}`} className={e.voided ? "text-muted-foreground line-through" : ""}>
            <TableCell className="whitespace-nowrap text-sm">{formatDate(e.date, dateFormat)}</TableCell>
            <TableCell className="text-sm">
              {e.kind === "PAYMENT" && e.id ? (
                <Link href={`/rent/payments/${e.id}`} className="hover:underline">
                  {e.description} {e.ref && <span className="text-muted-foreground">· {e.ref}</span>}
                </Link>
              ) : (
                e.description
              )}
              {showLease && e.leaseLabel && <span className="text-muted-foreground block text-xs">{e.leaseLabel}</span>}
            </TableCell>
            <TableCell className="text-right tabular-nums">{e.debit ? formatMoney(e.debit, currency) : ""}</TableCell>
            <TableCell className="text-success text-right tabular-nums">{e.credit ? formatMoney(e.credit, currency) : ""}</TableCell>
            <TableCell className={`text-right font-medium tabular-nums ${e.balance > 0 ? "text-destructive" : ""}`}>{formatMoney(e.balance, currency)}</TableCell>
            {canDeleteCharges && (
              <TableCell>
                {e.kind === "CHARGE" && e.id && (
                  <ConfirmAction action={deleteCharge.bind(null, e.id)} title="Remove this charge?" description="Use this to waive a charge. The removal is recorded in the audit log." confirmLabel="Remove charge" variant="ghost" size="icon">
                    <Trash2 className="size-4" />
                    <span className="sr-only">Remove charge</span>
                  </ConfirmAction>
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
