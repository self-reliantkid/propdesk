// PDF building helpers (pdfkit). Used for receipts, statements, monthly/yearly reports and
// property survey reports. Standard PDF fonts are used, so money is written as "GHS 1,200.00".
import PDFDocument from "pdfkit";

export type Doc = PDFKit.PDFDocument;

const BRAND = "#1d4f91";
const MUTED = "#5b6475";
const LINE = "#d9dee7";

export function newDoc(opts: { landscape?: boolean } = {}): Doc {
  return new PDFDocument({ size: "A4", layout: opts.landscape ? "landscape" : "portrait", margin: 48, bufferPages: true, info: { Producer: "PropertyDesk", Creator: "PropertyDesk" } });
}

export function toBuffer(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

export function header(doc: Doc, org: { name: string; address?: string | null; phone?: string | null; email?: string | null }, title: string, subtitle?: string) {
  const w = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const x = doc.page.margins.left;
  doc.rect(x, doc.y, w, 4).fill(BRAND);
  doc.moveDown(0.6);
  const top = doc.y;
  doc.fillColor("#111").font("Helvetica-Bold").fontSize(16).text(org.name, x, top, { width: w * 0.6 });
  doc.font("Helvetica").fontSize(9).fillColor(MUTED);
  for (const l of [org.address, org.phone, org.email].filter(Boolean)) doc.text(String(l), { width: w * 0.6 });
  const leftBottom = doc.y;
  doc.font("Helvetica-Bold").fontSize(18).fillColor(BRAND).text(title, x + w * 0.5, top, { width: w * 0.5, align: "right" });
  if (subtitle) doc.font("Helvetica").fontSize(10).fillColor(MUTED).text(subtitle, x + w * 0.5, doc.y, { width: w * 0.5, align: "right" });
  doc.y = Math.max(leftBottom, doc.y) + 14;
  doc.x = x;
  doc.moveTo(x, doc.y).lineTo(x + w, doc.y).strokeColor(LINE).lineWidth(1).stroke();
  doc.moveDown(0.8);
  doc.fillColor("#111");
}

export function heading(doc: Doc, text: string) {
  ensureSpace(doc, 40);
  doc.moveDown(0.4).font("Helvetica-Bold").fontSize(12).fillColor(BRAND).text(text, doc.page.margins.left);
  doc.moveDown(0.3).font("Helvetica").fontSize(10).fillColor("#111");
}

export function para(doc: Doc, text: string, opts: { muted?: boolean; size?: number } = {}) {
  doc.font("Helvetica").fontSize(opts.size ?? 10).fillColor(opts.muted ? MUTED : "#111").text(text, doc.page.margins.left, doc.y, { width: contentWidth(doc) });
  doc.fillColor("#111");
}

export function keyValues(doc: Doc, rows: [string, string][], cols = 2) {
  const w = contentWidth(doc);
  const colW = w / cols;
  const x0 = doc.page.margins.left;
  for (let i = 0; i < rows.length; i += cols) {
    ensureSpace(doc, 30);
    const y = doc.y;
    let maxY = y;
    for (let c = 0; c < cols && i + c < rows.length; c++) {
      const [k, v] = rows[i + c];
      doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(k.toUpperCase(), x0 + c * colW, y, { width: colW - 10 });
      doc.font("Helvetica").fontSize(10.5).fillColor("#111").text(v || "-", x0 + c * colW, doc.y + 1, { width: colW - 10 });
      maxY = Math.max(maxY, doc.y);
    }
    doc.y = maxY + 6;
  }
  doc.x = x0;
}

export type Column = { label: string; width: number; align?: "left" | "right" | "center" };

/** Simple table with header row, zebra striping and automatic page breaks. Widths are fractions. */
export function table(doc: Doc, columns: Column[], rows: (string | number)[][], opts: { totalRow?: (string | number)[]; fontSize?: number } = {}) {
  const w = contentWidth(doc);
  const x0 = doc.page.margins.left;
  const fs = opts.fontSize ?? 9;
  const widths = columns.map((c) => c.width * w);
  const drawRow = (cells: (string | number)[], o: { bold?: boolean; fill?: string; color?: string } = {}) => {
    doc.font(o.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs);
    const heights = cells.map((c, i) => doc.heightOfString(String(c ?? ""), { width: widths[i] - 8 }));
    const h = Math.max(...heights) + 8;
    ensureSpace(doc, h + 4, () => drawHeader());
    const y = doc.y;
    if (o.fill) doc.rect(x0, y, w, h).fill(o.fill);
    let x = x0;
    cells.forEach((c, i) => {
      doc.fillColor(o.color ?? "#111").font(o.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs).text(String(c ?? ""), x + 4, y + 4, { width: widths[i] - 8, align: columns[i].align ?? "left" });
      x += widths[i];
    });
    doc.y = y + h;
  };
  const drawHeader = () => drawRow(columns.map((c) => c.label), { bold: true, fill: "#eef2f8", color: "#1f2937" });
  drawHeader();
  rows.forEach((r, i) => drawRow(r, { fill: i % 2 ? "#fafbfc" : undefined }));
  if (opts.totalRow) {
    doc.moveTo(x0, doc.y).lineTo(x0 + w, doc.y).strokeColor(LINE).stroke();
    drawRow(opts.totalRow, { bold: true });
  }
  if (!rows.length) para(doc, "No records.", { muted: true });
  doc.x = x0;
  doc.moveDown(0.6);
}

export function contentWidth(doc: Doc) {
  return doc.page.width - doc.page.margins.left - doc.page.margins.right;
}

export function ensureSpace(doc: Doc, h: number, onNewPage?: () => void) {
  if (doc.y + h > doc.page.height - doc.page.margins.bottom - 20) {
    doc.addPage();
    onNewPage?.();
  }
}

/** Adds "Page x of y" and generation note to every page. Call before toBuffer. */
export function footer(doc: Doc, note: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - doc.page.margins.bottom + 12;
    const oldBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor(MUTED);
    doc.text(note, doc.page.margins.left, y, { width: contentWidth(doc) * 0.7, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, doc.page.margins.left, y, { width: contentWidth(doc), align: "right", lineBreak: false });
    doc.page.margins.bottom = oldBottom;
  }
}

export function pdfResponse(buf: Buffer, filename: string, download = false) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
