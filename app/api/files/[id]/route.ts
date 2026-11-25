import { getCtx } from "@/lib/session";
import { TENANT_VISIBLE_KINDS } from "@/lib/portal";
import { assertDocumentAccess } from "@/lib/documents";
import { readUpload } from "@/lib/storage";
import type { EntityType } from "@/lib/constants";
import { PermissionError } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Please sign in.", { status: 401 });
  const { id } = await params;
  const doc = await ctx.db.document.findUnique({ where: { id } });
  if (!doc) return new Response("Not found", { status: 404 });
  try {
    if (ctx.role === "TENANT") {
      // Portal tenants may only open files attached to their own repair requests.
      const job = doc.entityType === "MAINTENANCE" ? await ctx.db.maintenanceJob.findUnique({ where: { id: doc.entityId } }) : null;
      if (!job || !ctx.user.tenantId || job.tenantId !== ctx.user.tenantId || !TENANT_VISIBLE_KINDS.has(doc.kind)) throw new PermissionError();
    } else {
      assertDocumentAccess(ctx, doc.entityType as EntityType, doc.kind, "view", doc.propertyId);
    }
  } catch {
    return new Response("You do not have access to this file.", { status: 403 });
  }
  let buf: Buffer;
  try {
    buf = await readUpload(ctx.orgId, doc.storedName);
  } catch {
    return new Response("The file is missing from storage. Please contact support.", { status: 410 });
  }
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Length": String(buf.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${encodeURIComponent(doc.fileName)}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
