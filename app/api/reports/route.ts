// Monthly / yearly reports as PDF, Excel or CSV.
// GET /api/reports?kind=pack|rent|occupancy|maintenance|expenses|profit&range=month&month=2026-03
//     (or range=year&year=2026)&property=<id>&format=pdf|xlsx|csv
import { getCtx } from "@/lib/session";
import { rateLimitResponse } from "@/lib/rate-limit";
import { prisma } from "@/lib/db";
import { todayIn, formatDateTime } from "@/lib/dates";
import { pdfResponse } from "@/lib/pdf";
import { audit } from "@/lib/audit";
import { BUILDERS, REPORT_KINDS, allowedKinds, parseRange, type ReportKind } from "@/lib/reports/data";
import { reportsToCsv, reportsToPdf, reportsToXlsx } from "@/lib/reports/render";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  const limited = rateLimitResponse(`report:${ctx.user.id}`, 60, 600);
  if (limited) return limited;
  if (!ctx.can("reports.operational")) return new Response("You don't have access to reports.", { status: 403 });
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") ?? "pack";
  const allowed = allowedKinds(ctx.can);
  let kinds: ReportKind[];
  if (kind === "pack") kinds = allowed;
  else if (kind in REPORT_KINDS && allowed.includes(kind as ReportKind)) kinds = [kind as ReportKind];
  else return new Response("You don't have access to this report.", { status: 403 });

  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const range = parseRange(url.searchParams, todayIn(org.timezone));
  const propertyId = url.searchParams.get("property") || undefined;
  let propertyLabel: string | undefined;
  if (propertyId) {
    const p = await ctx.db.property.findUnique({ where: { id: propertyId }, select: { name: true } });
    if (!p) return new Response("Property not found.", { status: 404 });
    propertyLabel = p.name;
  }
  const opts = { propertyId, showCosts: ctx.can("maintenance.costs") };
  const reports = [];
  for (const k of kinds) reports.push(await BUILDERS[k](ctx.db, range, opts));

  const title = kind === "pack" ? (range.kind === "year" ? "Yearly report" : "Monthly report") : REPORT_KINDS[kind as ReportKind].label + " report";
  const meta = { org, periodLabel: range.label, propertyLabel, generatedAt: formatDateTime(new Date(), org.timezone) };
  const format = url.searchParams.get("format") ?? "pdf";
  const base = `${title} ${range.label}${propertyLabel ? ` ${propertyLabel}` : ""}`.replace(/[^\w\- ]/g, "").replace(/\s+/g, "-").toLowerCase();
  await audit({ orgId: ctx.orgId, user: ctx.user, action: "EXPORT", entityType: "Report", entityId: kind, summary: `Downloaded ${title} (${range.label}${propertyLabel ? `, ${propertyLabel}` : ""}) as ${format.toUpperCase()}` });

  if (format === "xlsx") {
    const buf = await reportsToXlsx(reports, meta, title);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${base}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  if (format === "csv") {
    return new Response(reportsToCsv(reports, meta), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"`, "Cache-Control": "private, no-store" },
    });
  }
  const buf = await reportsToPdf(reports, meta, title);
  return pdfResponse(buf, `${base}.pdf`, url.searchParams.get("download") === "1");
}
