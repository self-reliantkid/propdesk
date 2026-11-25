import { getCtx } from "@/lib/session";
import { surveyPdf } from "@/lib/reports/survey";
import { pdfResponse } from "@/lib/pdf";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  if (!ctx.can("inspection.view")) return new Response("Forbidden", { status: 403 });
  const url = new URL(req.url);
  const r = await surveyPdf(ctx, { inspectionId: url.searchParams.get("inspectionId") ?? undefined, propertyId: url.searchParams.get("propertyId") ?? undefined });
  if (!r) return new Response("Not found", { status: 404 });
  return pdfResponse(r.buf, r.name, url.searchParams.get("download") === "1");
}
