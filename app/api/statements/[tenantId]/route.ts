import { getCtx } from "@/lib/session";
import { prisma } from "@/lib/db";
import { buildLedger, summarizeBalance } from "@/lib/domain/rent";
import { footer, header, keyValues, newDoc, pdfResponse, table, toBuffer } from "@/lib/pdf";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { formatMoneyPlain } from "@/lib/money";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  const { tenantId } = await params;
  const allowed = ctx.role === "TENANT" ? ctx.user.tenantId === tenantId : ctx.can("rent.view");
  if (!allowed) return new Response("Forbidden", { status: 403 });
  const tenant = await ctx.db.tenant.findUnique({ where: { id: tenantId }, include: { leases: { include: { charges: true, payments: true, unit: { include: { property: true } } } } } });
  if (!tenant) return new Response("Not found", { status: 404 });
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const today = todayIn(org.timezone);
  const charges = tenant.leases.flatMap((l) => l.charges);
  const payments = tenant.leases.flatMap((l) => l.payments);
  const s = summarizeBalance(charges, payments, today);
  const doc = newDoc();
  header(doc, org, "STATEMENT", `As at ${formatDate(today, org.dateFormat)}`);
  keyValues(doc, [
    ["Tenant", tenant.fullName],
    ["Phone", tenant.phone],
    ["Units", tenant.leases.map((l) => `${l.unit.property.name} ${l.unit.unitNumber}`).join(", ")],
    [s.balance >= 0 ? "Balance owed" : "In credit", formatMoneyPlain(Math.abs(s.balance), org.currency)],
  ]);
  const ledger = buildLedger(charges, payments, today);
  table(
    doc,
    [
      { label: "Date", width: 0.14 },
      { label: "Description", width: 0.44 },
      { label: "Charged", width: 0.14, align: "right" },
      { label: "Paid", width: 0.14, align: "right" },
      { label: "Balance", width: 0.14, align: "right" },
    ],
    ledger.map((e) => [formatDate(e.date, org.dateFormat), e.description + (e.ref ? ` (${e.ref})` : ""), e.debit ? formatMoneyPlain(e.debit, org.currency) : "", e.credit ? formatMoneyPlain(e.credit, org.currency) : "", formatMoneyPlain(e.balance, org.currency)]),
  );
  footer(doc, `Generated ${formatDateTime(new Date(), org.timezone)} · ${org.name}`);
  return pdfResponse(await toBuffer(doc), `statement-${tenant.fullName}.pdf`);
}
