"use server";
import { revalidatePath } from "next/cache";
import { handle, UserError, type ActionState } from "@/lib/actions";
import { getCtx } from "@/lib/session";
import { assertDocumentAccess, resolveEntityProperty } from "@/lib/documents";
import { DOCUMENT_KINDS, ENTITY_TYPES, type EntityType } from "@/lib/constants";
import { deleteUpload, IMAGE_TYPES, DOCUMENT_TYPES, saveUpload, UploadError } from "@/lib/storage";
import { audit } from "@/lib/audit";
import { PermissionError } from "@/lib/permissions";

const PHOTO_KINDS = new Set(["PHOTO", "BEFORE_PHOTO", "AFTER_PHOTO"]);

export async function uploadDocuments(entityType: EntityType, entityId: string, revalidate: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await getCtx();
    if (!ctx) throw new PermissionError("Your session has ended. Please sign in again.");
    if (!ENTITY_TYPES.includes(entityType)) throw new UserError("Unknown record type.");
    const kind = String(fd.get("kind") ?? "OTHER");
    if (!(kind in DOCUMENT_KINDS.labels)) throw new UserError("Please choose what kind of file this is.");
    const propertyId = await resolveEntityProperty(ctx, entityType, entityId);
    if (propertyId === undefined) throw new UserError("Record not found.");
    assertDocumentAccess(ctx, entityType, kind, "edit", propertyId);
    const files = fd.getAll("files").filter((f): f is File => typeof f === "object" && "size" in f && f.size > 0);
    if (!files.length) throw new UserError("Please choose at least one file.", "files");
    if (files.length > 20) throw new UserError("Please upload at most 20 files at a time.", "files");
    const caption = String(fd.get("caption") ?? "").trim().slice(0, 200) || null;
    let saved = 0;
    try {
      for (const f of files) {
        const s = await saveUpload(ctx.orgId, f, PHOTO_KINDS.has(kind) ? IMAGE_TYPES : DOCUMENT_TYPES);
        await ctx.db.document.create({
          data: { organizationId: ctx.orgId, entityType, entityId, kind, propertyId, caption, uploadedById: ctx.user.id, ...s },
        });
        saved++;
      }
    } catch (e) {
      if (e instanceof UploadError) throw new UserError((saved ? `${saved} file(s) uploaded, but ` : "") + e.message, "files");
      throw e;
    }
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Document", entityId, summary: `Uploaded ${saved} ${DOCUMENT_KINDS.labels[kind as keyof typeof DOCUMENT_KINDS.labels].toLowerCase()} file(s) to ${entityType.toLowerCase()}` });
    revalidatePath(revalidate);
    return { ok: true, message: saved === 1 ? "File uploaded." : `${saved} files uploaded.` };
  });
}

export async function deleteDocument(documentId: string, revalidate: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await getCtx();
    if (!ctx) throw new PermissionError("Your session has ended. Please sign in again.");
    const doc = await ctx.db.document.findUnique({ where: { id: documentId } });
    if (!doc) throw new UserError("File not found.");
    assertDocumentAccess(ctx, doc.entityType as EntityType, doc.kind, "edit", doc.propertyId);
    await ctx.db.document.delete({ where: { id: doc.id } });
    await deleteUpload(ctx.orgId, doc.storedName);
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Document", entityId: doc.entityId, summary: `Deleted file "${doc.fileName}"` });
    revalidatePath(revalidate);
    return { ok: true, message: "File deleted." };
  });
}
