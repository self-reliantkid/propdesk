import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Documents } from "@/components/documents";
import { ConfirmAction } from "@/components/confirm-action";
import { Alert } from "@/components/ui/alert";
import { requirePagePermission } from "@/lib/session";
import { jobFormData } from "@/lib/services/job-form-data";
import { toDateInput } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deleteExpense, saveExpense } from "../actions";
import { ExpenseForm } from "../expense-form";

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("expense.view");
  const { id } = await params;
  const e = await ctx.db.expense.findUnique({ where: { id }, include: { maintenanceJob: { select: { id: true, reference: true } } } });
  if (!e) notFound();
  const canEdit = ctx.can("expense.edit") && !e.maintenanceJobId;
  const { properties } = await jobFormData(ctx);
  return (
    <>
      <PageHeader
        back={{ href: "/expenses", label: "Expenses" }}
        title={e.description}
        description={formatMoney(e.amount, ctx.org.currency)}
        actions={
          canEdit && (
            <ConfirmAction action={deleteExpense.bind(null, id)} title="Delete this expense?" description="This cannot be undone." confirmLabel="Delete" variant="ghost">
              <Trash2 /> Delete
            </ConfirmAction>
          )
        }
      />
      <div className="space-y-4">
        {e.maintenanceJob && (
          <Alert variant="info">
            <Wrench />
            <div>
              This expense was created automatically from repair{" "}
              <Link href={`/maintenance/${e.maintenanceJob.id}`} className="font-medium underline">
                {e.maintenanceJob.reference}
              </Link>
              . To change it, update the final cost on the repair.
            </div>
          </Alert>
        )}
        {canEdit ? (
          <ExpenseForm action={saveExpense.bind(null, id)} properties={properties} currency={ctx.org.currency} expense={{ ...e, date: toDateInput(e.date) }} />
        ) : null}
        <Documents ctx={ctx} entityType="EXPENSE" entityId={id} kinds={["RECEIPT", "INVOICE", "OTHER"]} title="Receipts & invoices" revalidate={`/expenses/${id}`} canEdit={ctx.can("expense.edit")} />
      </div>
    </>
  );
}
