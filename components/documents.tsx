import { FileText, ImageIcon, Trash2 } from "lucide-react";
import type { Ctx } from "@/lib/session";
import { DOCUMENT_KINDS, type DocumentKind, type EntityType } from "@/lib/constants";
import { canSeeDocumentKind } from "@/lib/documents";
import { formatDate } from "@/lib/dates";
import { ConfirmAction } from "@/components/confirm-action";
import { UploadForm } from "@/components/upload-form";
import { deleteDocument } from "@/app/actions/documents";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export async function Documents({
  ctx,
  entityType,
  entityId,
  kinds,
  title = "Photos & documents",
  description,
  revalidate,
  canEdit,
}: {
  ctx: Ctx;
  entityType: EntityType;
  entityId: string;
  kinds: DocumentKind[];
  title?: string;
  description?: string;
  revalidate: string;
  canEdit: boolean;
}) {
  const visibleKinds = kinds.filter((k) => canSeeDocumentKind(ctx, entityType, k));
  const docs = (await ctx.db.document.findMany({ where: { entityType, entityId, kind: { in: visibleKinds } }, orderBy: { createdAt: "desc" } }));
  const images = docs.filter((d) => d.mimeType.startsWith("image/"));
  const files = docs.filter((d) => !d.mimeType.startsWith("image/"));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">
        {docs.length === 0 && (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <ImageIcon className="size-4" /> No files uploaded yet.
          </p>
        )}
        {images.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((d) => (
              <li key={d.id} className="group relative overflow-hidden rounded-lg border">
                <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${d.id}`} alt={d.caption ?? d.fileName} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                </a>
                <div className="flex items-center justify-between gap-1 p-2 text-xs">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{DOCUMENT_KINDS.labels[d.kind as DocumentKind]}</span>
                    <span className="text-muted-foreground block truncate">{d.caption ?? formatDate(d.createdAt, ctx.org.dateFormat)}</span>
                  </span>
                  {canEdit && (
                    <ConfirmAction action={deleteDocument.bind(null, d.id, revalidate)} title="Delete this photo?" description="This cannot be undone." confirmLabel="Delete" variant="ghost" size="icon">
                      <Trash2 className="size-4" />
                      <span className="sr-only">Delete</span>
                    </ConfirmAction>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {files.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {files.map((d) => (
              <li key={d.id} className="flex items-center gap-3 p-3">
                <FileText className="text-muted-foreground size-5 shrink-0" />
                <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 hover:underline">
                  <span className="block truncate text-sm font-medium">{d.fileName}</span>
                  <span className="text-muted-foreground block text-xs">
                    {DOCUMENT_KINDS.labels[d.kind as DocumentKind]} · {formatDate(d.createdAt, ctx.org.dateFormat)} · {(d.size / 1024).toFixed(0)} KB
                  </span>
                </a>
                {canEdit && (
                  <ConfirmAction action={deleteDocument.bind(null, d.id, revalidate)} title="Delete this file?" description="This cannot be undone." confirmLabel="Delete" variant="ghost" size="icon">
                    <Trash2 className="size-4" />
                    <span className="sr-only">Delete</span>
                  </ConfirmAction>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && visibleKinds.length > 0 && (
          <UploadForm entityType={entityType} entityId={entityId} kinds={visibleKinds.map((k) => ({ value: k, label: DOCUMENT_KINDS.labels[k] }))} revalidate={revalidate} />
        )}
      </CardContent>
    </Card>
  );
}
