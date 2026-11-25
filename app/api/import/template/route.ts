import { getCtx } from "@/lib/session";
import { IMPORT_KINDS, templateCsv, type ImportKind } from "@/lib/import/fields";

export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  if (!ctx.can("data.import")) return new Response("Forbidden", { status: 403 });
  const kind = new URL(req.url).searchParams.get("kind") as ImportKind;
  if (!(kind in IMPORT_KINDS)) return new Response("Unknown template", { status: 404 });
  return new Response(templateCsv(kind), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="propertydesk-${kind}-template.csv"`, "Cache-Control": "no-store" },
  });
}
