// Turns report data (lib/reports/data.ts) into PDF, Excel (.xlsx) and CSV files.
import ExcelJS from "exceljs";
import { formatDate } from "../dates";
import { formatMoneyPlain, toMajor } from "../money";
import { contentWidth, ensureSpace, footer, header, heading, keyValues, newDoc, para, table, toBuffer, type Doc } from "../pdf";
import type { Cell, Chart, Col, ColKind, Report } from "./data";

export type Meta = { org: { name: string; address?: string | null; phone?: string | null; email?: string | null; currency: string; dateFormat: string }; periodLabel: string; propertyLabel?: string; generatedAt: string };

function fmt(v: Cell, kind: ColKind | undefined, m: Meta): string {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return formatDate(v, m.org.dateFormat);
  switch (kind) {
    case "money":
      return formatMoneyPlain(Number(v), m.org.currency);
    case "pct":
      return `${v}%`;
    case "int":
      return typeof v === "number" ? v.toLocaleString("en-GB") : String(v);
    default:
      return String(v);
  }
}

// ---------------------------------------------------------------- PDF
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function compact(v: number) {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${+(v / 1_000).toFixed(1)}k`;
  return String(Math.round(v));
}

/** Grouped bar chart drawn with vector graphics. Values in money charts are minor units. */
export function pdfBarChart(doc: Doc, chart: Chart, opts: { money?: boolean; currency?: string } = {}) {
  const h = 190;
  ensureSpace(doc, h + 40);
  const x0 = doc.page.margins.left;
  const w = contentWidth(doc);
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#111").text(chart.title, x0, doc.y);
  const top = doc.y + 6;
  const axisW = 42;
  const plotX = x0 + axisW;
  const plotW = w - axisW;
  const plotH = h - 50;
  const scale = (v: number) => (opts.money ? toMajor(v) : v);
  const raw = Math.max(0, ...chart.series.flatMap((s) => s.values.map(scale)));
  // whole-number charts (e.g. unit counts) get whole-number gridlines
  const max = !opts.money && raw <= 20 ? Math.max(4, Math.ceil(raw / 4) * 4) : niceMax(raw);
  // grid + y labels
  doc.font("Helvetica").fontSize(7).fillColor("#5b6475");
  for (let i = 0; i <= 4; i++) {
    const y = top + plotH - (plotH * i) / 4;
    doc.moveTo(plotX, y).lineTo(plotX + plotW, y).lineWidth(0.5).strokeColor(i === 0 ? "#9aa5b4" : "#e3e8ee").stroke();
    doc.fillColor("#5b6475").text(compact((max * i) / 4), x0, y - 3.5, { width: axisW - 6, align: "right", lineBreak: false });
  }
  // bars
  const groups = chart.labels.length;
  const groupW = plotW / Math.max(1, groups);
  const n = chart.series.length;
  const barW = Math.min(14, (groupW * 0.7 - (n - 1) * 2) / n);
  chart.labels.forEach((label, gi) => {
    const gx = plotX + gi * groupW + (groupW - (n * barW + (n - 1) * 2)) / 2;
    chart.series.forEach((s, si) => {
      const v = scale(s.values[gi] ?? 0);
      const bh = (Math.max(0, v) / max) * plotH;
      if (bh > 0) doc.rect(gx + si * (barW + 2), top + plotH - bh, barW, bh).fill(s.color);
    });
    doc.fillColor("#5b6475").fontSize(7).text(label, plotX + gi * groupW, top + plotH + 4, { width: groupW, align: "center", lineBreak: false });
  });
  // legend
  let lx = plotX;
  const ly = top + plotH + 18;
  for (const s of chart.series) {
    doc.circle(lx + 4, ly + 4, 3.5).fill(s.color);
    doc.fillColor("#111").fontSize(8).text(s.name + (opts.money ? ` (${opts.currency})` : ""), lx + 11, ly, { lineBreak: false });
    lx += 11 + doc.widthOfString(s.name + (opts.money ? ` (${opts.currency})` : "")) + 18;
  }
  doc.y = ly + 22;
  doc.x = x0;
}

/** In PDF tables money is shown without the currency (it is in the column header) so it never wraps. */
function pdfCell(v: Cell, kind: ColKind | undefined, m: Meta) {
  if (kind === "money" && typeof v === "number") return toMajor(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return fmt(v, kind, m);
}

function pdfSection(doc: Doc, s: Report["sections"][number], m: Meta) {
  ensureSpace(doc, 90);
  heading(doc, s.title);
  if (s.note) para(doc, s.note, { muted: true, size: 8.5 });
  if (s.note) doc.moveDown(0.3);
  const total = s.columns.reduce((a, c) => a + (c.width ?? 1 / s.columns.length), 0);
  const cols = s.columns.map((c) => ({ label: c.kind === "money" ? `${c.label} (${m.org.currency})` : c.label, width: (c.width ?? 1 / s.columns.length) / total, align: c.kind && c.kind !== "text" && c.kind !== "date" ? ("right" as const) : ("left" as const) }));
  const rows = s.rows.map((r) => s.columns.map((c) => pdfCell(r[c.key], c.kind, m)));
  table(doc, cols, rows, { totalRow: s.totals && s.rows.length ? s.columns.map((c) => pdfCell(s.totals![c.key], c.kind, m)) : undefined, fontSize: 8.5 });
}

export async function reportsToPdf(reports: Report[], m: Meta, title: string): Promise<Buffer> {
  const doc = newDoc();
  header(doc, m.org, title, [m.periodLabel, m.propertyLabel].filter(Boolean).join(" · "));
  reports.forEach((r, i) => {
    if (i > 0) {
      doc.addPage();
      doc.font("Helvetica-Bold").fontSize(15).fillColor("#1d4f91").text(r.title, doc.page.margins.left, doc.y);
      doc.moveDown(0.5);
    } else if (reports.length > 1) {
      doc.font("Helvetica-Bold").fontSize(15).fillColor("#1d4f91").text(r.title);
      doc.moveDown(0.5);
    }
    keyValues(
      doc,
      r.summary.map((s) => [s.label, typeof s.value === "number" ? fmt(s.value, s.kind, m) : s.value]),
      3,
    );
    for (const c of r.charts) {
      doc.moveDown(0.5);
      pdfBarChart(doc, c, { money: r.kind !== "occupancy", currency: m.org.currency });
    }
    for (const s of r.sections) pdfSection(doc, s, m);
  });
  footer(doc, `${m.org.name} · ${title} · ${m.periodLabel} · generated ${m.generatedAt}`);
  return toBuffer(doc);
}

// ---------------------------------------------------------------- Excel
function sheetName(name: string, used: Set<string>) {
  let base = name.replace(/[\\/?*[\]:]/g, " ").slice(0, 28);
  let n = base;
  let i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 25)} ${i++}`;
  used.add(n.toLowerCase());
  base = n;
  return base;
}

function excelValue(v: Cell, kind: ColKind | undefined): ExcelJS.CellValue {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (kind === "money" && typeof v === "number") return toMajor(v);
  if (kind === "pct" && typeof v === "number") return v / 100;
  return v as string | number;
}

function excelFormat(kind: ColKind | undefined, m: Meta) {
  if (kind === "money") return "#,##0.00";
  if (kind === "pct") return "0%";
  if (kind === "int") return "#,##0";
  if (kind === "date") return m.org.dateFormat.replace(/M/g, "m"); // Excel uses lower-case m for months in dates
  return undefined;
}

export async function reportsToXlsx(reports: Report[], m: Meta, title: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PropertyDesk";
  wb.created = new Date();
  const used = new Set<string>();
  const summary = wb.addWorksheet(sheetName("Summary", used));
  summary.addRow([`${m.org.name} – ${title}`]).font = { bold: true, size: 14 };
  summary.addRow([[m.periodLabel, m.propertyLabel].filter(Boolean).join(" · ")]);
  summary.addRow([`Money in ${m.org.currency}. Generated ${m.generatedAt}.`]).font = { italic: true, color: { argb: "FF5B6475" } };
  for (const r of reports) {
    summary.addRow([]);
    summary.addRow([r.title]).font = { bold: true, size: 12 };
    for (const s of r.summary) {
      const row = summary.addRow([s.label, typeof s.value === "number" ? (excelValue(s.value, s.kind) as number) : s.value]);
      const f = excelFormat(s.kind, m);
      if (f) row.getCell(2).numFmt = f;
    }
  }
  summary.getColumn(1).width = 36;
  summary.getColumn(2).width = 22;

  for (const r of reports) {
    for (const s of r.sections) {
      const ws = wb.addWorksheet(sheetName(reports.length > 1 ? `${r.title.replace(/ report$/i, "")} - ${s.title}` : s.title, used), { views: [{ state: "frozen", ySplit: 1 }] });
      const head = ws.addRow(s.columns.map((c) => c.label + (c.kind === "money" ? ` (${m.org.currency})` : "")));
      head.font = { bold: true };
      head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2F8" } };
      for (const row of s.rows) ws.addRow(s.columns.map((c) => excelValue(row[c.key], c.kind)));
      if (s.totals && s.rows.length) ws.addRow(s.columns.map((c) => excelValue(s.totals![c.key], c.kind))).font = { bold: true };
      s.columns.forEach((c: Col, i) => {
        const col = ws.getColumn(i + 1);
        const f = excelFormat(c.kind, m);
        if (f) col.numFmt = f;
        col.width = Math.min(45, Math.max(10, c.label.length + 4, ...s.rows.slice(0, 200).map((r) => fmt(r[c.key], c.kind, m).length + 2)));
      });
      if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.columns.length } };
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------- CSV
function csvCell(v: Cell, kind: ColKind | undefined): string {
  let s: string;
  if (v === null || v === undefined) s = "";
  else if (v instanceof Date) s = v.toISOString().slice(0, 10);
  else if (kind === "money" && typeof v === "number") s = toMajor(v).toFixed(2);
  else s = String(v);
  // Neutralise spreadsheet formula injection, then quote.
  if (/^[=+\-@\t\r]/.test(s) && !(typeof v === "number")) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One CSV file; sections follow each other with a title line and a blank line between. */
export function reportsToCsv(reports: Report[], m: Meta): string {
  const lines: string[] = [];
  for (const r of reports) {
    for (const s of r.sections) {
      if (reports.length > 1 || r.sections.length > 1) lines.push(csvCell(`${r.title} – ${s.title} (${m.periodLabel})`, "text"));
      lines.push(s.columns.map((c) => csvCell(c.label + (c.kind === "money" ? ` (${m.org.currency})` : ""), "text")).join(","));
      for (const row of s.rows) lines.push(s.columns.map((c) => csvCell(row[c.key], c.kind)).join(","));
      if (s.totals && s.rows.length) lines.push(s.columns.map((c) => csvCell(s.totals![c.key], c.kind)).join(","));
      lines.push("");
    }
  }
  return "﻿" + lines.join("\r\n");
}
