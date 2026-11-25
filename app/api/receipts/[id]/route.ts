import { getCtx } from "@/lib/session";
import { receiptPdf } from "@/lib/reports/receipt";
import { pdfResponse } from "@/lib/pdf";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  const { id } = await params;
  if (ctx.role === "TENANT") {
    // portal tenants: only their own receipts
    const p = await ctx.db.payment.findUnique({ where: { id }, select: { tenantId: true } });
    if (!p || p.tenantId !== ctx.user.tenantId) return new Response("Not found", { status: 404 });
  } else if (!ctx.can("rent.view")) {
    return new Response("You do not have access to receipts.", { status: 403 });
  }
  const r = await receiptPdf(ctx.db, ctx.orgId, id);
  if (!r) return new Response("Not found", { status: 404 });
  return pdfResponse(r.buf, `receipt-${r.receiptNo}.pdf`, new URL(req.url).searchParams.get("download") === "1");
}
