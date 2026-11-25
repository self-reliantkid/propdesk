// Secure file storage for uploads. Files live outside /public under UPLOAD_DIR/<orgId>/,
// get random names, and their real type is checked from the file contents (magic bytes),
// not from the name or the browser-supplied type.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { env } from "./env";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"];
export const DOCUMENT_TYPES = ["application/pdf", ...IMAGE_TYPES];

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

export class UploadError extends Error {}

export function uploadRoot() {
  return path.resolve(env.uploadDir);
}

function orgDir(orgId: string) {
  if (!/^[a-z0-9]+$/i.test(orgId)) throw new UploadError("Invalid organisation");
  return path.join(uploadRoot(), orgId);
}

export function filePath(orgId: string, storedName: string) {
  if (!/^[a-f0-9-]+\.[a-z0-9]+$/i.test(storedName)) throw new UploadError("Invalid file name");
  return path.join(orgDir(orgId), storedName);
}

/** Detects the real file type from the first bytes. */
export function sniffType(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a") return "image/gif";
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (["heic", "heix", "hevc", "heim", "heis"].includes(brand)) return "image/heic";
    if (["mif1", "msf1"].includes(brand)) return "image/heif";
  }
  return null;
}

export type SavedFile = { storedName: string; fileName: string; mimeType: string; size: number };

export async function saveUpload(orgId: string, file: File, allowed: string[] = DOCUMENT_TYPES): Promise<SavedFile> {
  if (!file || typeof file.arrayBuffer !== "function") throw new UploadError("No file received.");
  if (file.size === 0) throw new UploadError(`"${file.name}" is empty.`);
  if (file.size > env.maxUploadBytes)
    throw new UploadError(`"${file.name}" is too large. The limit is ${Math.round(env.maxUploadBytes / 1024 / 1024)} MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniffType(buf);
  if (!type || !allowed.includes(type)) {
    const kinds = allowed.includes("application/pdf") ? "PDF or photo (JPG, PNG, WEBP, HEIC)" : "photo (JPG, PNG, WEBP, HEIC)";
    throw new UploadError(`"${file.name}" is not an accepted file. Please upload a ${kinds}.`);
  }
  const storedName = `${crypto.randomUUID()}.${EXT[type]}`;
  const dir = orgDir(orgId);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, storedName), buf, { mode: 0o600 });
  const fileName = path.basename(file.name).replace(/[^\w.\- ()]/g, "_").slice(0, 120) || `upload.${EXT[type]}`;
  return { storedName, fileName, mimeType: type, size: buf.length };
}

/** Saves a generated buffer (e.g. test fixture or import). */
export async function saveBuffer(orgId: string, buf: Buffer, fileName: string): Promise<SavedFile> {
  const type = sniffType(buf);
  if (!type) throw new UploadError("Unsupported file type");
  const storedName = `${crypto.randomUUID()}.${EXT[type]}`;
  await fs.promises.mkdir(orgDir(orgId), { recursive: true });
  await fs.promises.writeFile(path.join(orgDir(orgId), storedName), buf, { mode: 0o600 });
  return { storedName, fileName, mimeType: type, size: buf.length };
}

export async function readUpload(orgId: string, storedName: string): Promise<Buffer> {
  return fs.promises.readFile(filePath(orgId, storedName));
}

export async function deleteUpload(orgId: string, storedName: string) {
  await fs.promises.rm(filePath(orgId, storedName), { force: true });
}
