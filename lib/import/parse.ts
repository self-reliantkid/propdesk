// Reads an uploaded CSV or Excel file into a header row and data rows.
import Papa from "papaparse";
import ExcelJS from "exceljs";
import type { Raw } from "./fields";

export const MAX_IMPORT_ROWS = 5000;
export class ImportFileError extends Error {}

export type Parsed = { headers: string[]; rows: Raw[][]; sheet?: string; firstRow: number };

function cellValue(v: ExcelJS.CellValue): Raw {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if ("result" in v) return cellValue((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join("");
    if ("text" in v) return String((v as ExcelJS.CellHyperlinkValue).text);
    if ("error" in v) return null;
    return String(v);
  }
  return v as Raw;
}

function finish(all: Raw[][], sheet?: string): Parsed {
  const headerIdx = all.findIndex((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));
  if (headerIdx < 0) throw new ImportFileError("The file is empty.");
  const headerRow = all[headerIdx];
  const headers = headerRow.map((h, i) => (h === null || h === undefined || String(h).trim() === "" ? `Column ${i + 1}` : String(h).trim().replace(/^﻿/, "")));
  // make duplicate header names unique
  const counts: Record<string, number> = {};
  const unique = headers.map((h) => (counts[h] = (counts[h] ?? 0) + 1) > 1 ? `${h} (${counts[h]})` : h);
  const rows = all.slice(headerIdx + 1).filter((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));
  if (!rows.length) throw new ImportFileError("The file has a header row but no data.");
  if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError(`The file has ${rows.length} rows. Please split it into files of at most ${MAX_IMPORT_ROWS} rows.`);
  return { headers: unique, rows: rows.map((r) => unique.map((_, i) => r[i] ?? null)), sheet, firstRow: headerIdx + 2 };
}

export async function parseImportFile(name: string, buf: Buffer): Promise<Parsed> {
  const lower = name.toLowerCase();
  if (lower.endsWith(".xlsx") || (buf[0] === 0x50 && buf[1] === 0x4b)) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    } catch {
      throw new ImportFileError("This Excel file could not be read. Save it as .xlsx (Excel 2007 or later) or as CSV and try again.");
    }
    const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
    if (!ws) throw new ImportFileError("The workbook has no data.");
    const all: Raw[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals: Raw[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => (vals[col - 1] = cellValue(cell.value)));
      all[n - 1] = vals;
    });
    for (let i = 0; i < all.length; i++) all[i] = all[i] ?? [];
    return finish(all, ws.name);
  }
  if (lower.endsWith(".xls")) throw new ImportFileError("Old .xls files are not supported. In Excel choose File > Save As > Excel Workbook (.xlsx) or CSV.");
  const text = buf.toString("utf8").replace(/^﻿/, "");
  if (text.includes("\u0000")) throw new ImportFileError("This does not look like a CSV or Excel file.");
  const res = Papa.parse<string[]>(text, { skipEmptyLines: "greedy", delimiter: "" });
  if (res.errors.length && !res.data.length) throw new ImportFileError(`The CSV file could not be read: ${res.errors[0].message}`);
  return finish(res.data as Raw[][]);
}
