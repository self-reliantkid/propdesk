// Data export: GET /api/export?table=all (ZIP), ?table=json, or ?table=<name>&format=csv|xlsx
import { getCtx } from "@/lib/session";
import { rateLimitResponse } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { EXPORT_TABLES, dumpOrganisation, exportTable, fullExportZip, sectionToCsv, type ExportTable } from "@/lib/export/tables";
import { reportsToXlsx } from "@/lib/reports/render";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/dates";

export const dynamic = "force-dynamic";

function download(body: BodyInit, type: string, name: string) {
  return new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });
}

export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  const limited = rateLimitResponse(`export:${ctx.user.id}`, 20, 3600);
  if (limited) return limited;
  if (!ctx.can("data.export")) return new Response("Only owners can export data.", { status: 403 });
  const url = new URL(req.url);
  const table = url.searchParams.get("table") ?? "all";
  const stamp = new Date().toISOString().slice(0, 10);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const slug = org.slug.replace(/[^a-z0-9-]/gi, "");

  if (table === "all") {
    const { buf, files, missing } = await fullExportZip(ctx.db, ctx.orgId);
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "EXPORT", entityType: "Organization", entityId: ctx.orgId, summary: `Downloaded full data export (${files} files${missing ? `, ${missing} missing` : ""})` });
    return download(new Uint8Array(buf), "application/zip", `propertydesk-${slug}-export-${stamp}.zip`);
  }
  if (table === "json") {
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "EXPORT", entityType: "Organization", entityId: ctx.orgId, summary: "Downloaded JSON data export" });
    return download(JSON.stringify(await dumpOrganisation(ctx.orgId), null, 1), "application/json", `propertydesk-${slug}-data-${stamp}.json`);
  }
  if (!(table in EXPORT_TABLES)) return new Response("Unknown table", { status: 404 });
  const section = await exportTable(ctx.db, table as ExportTable);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  await audit({ orgId: ctx.orgId, user: ctx.user, action: "EXPORT", entityType: "Organization", entityId: ctx.orgId, summary: `Downloaded ${section.title} (${format.toUpperCase()})` });
  if (format === "xlsx") {
    const buf = await reportsToXlsx(
      [{ kind: "rent", title: section.title, summary: [], charts: [], sections: [section] }],
      { org, periodLabel: `Exported ${formatDateTime(new Date(), org.timezone)}`, generatedAt: formatDateTime(new Date(), org.timezone) },
      section.title,
    );
    return download(new Uint8Array(buf), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `propertydesk-${table}-${stamp}.xlsx`);
  }
  return download(sectionToCsv(section), "text/csv; charset=utf-8", `propertydesk-${table}-${stamp}.csv`);
}
