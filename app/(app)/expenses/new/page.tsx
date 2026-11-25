import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { requirePagePermission } from "@/lib/session";
import { jobFormData } from "@/lib/services/job-form-data";
import { todayIn, toDateInput } from "@/lib/dates";
import { saveExpense } from "../actions";
import { ExpenseForm } from "../expense-form";

export const metadata = { title: "Add expense" };

export default async function NewExpense({ searchParams }: { searchParams: Promise<{ propertyId?: string }> }) {
  const ctx = await requirePagePermission("expense.edit");
  const sp = await searchParams;
  const { properties } = await jobFormData(ctx);
  return (
    <>
      <PageHeader title="Add an expense" description="Taxes, insurance, utilities, repairs and other costs." back={{ href: "/expenses", label: "Expenses" }} />
      {properties.length === 0 ? (
        <EmptyState title="Add a property first" />
      ) : (
        <ExpenseForm action={saveExpense.bind(null, null)} properties={properties} currency={ctx.org.currency} isNew expense={{ propertyId: sp.propertyId, date: toDateInput(todayIn(ctx.org.timezone)) }} />
      )}
    </>
  );
}
