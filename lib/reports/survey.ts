// Property condition survey report (PDF) for the engineering team.
import { prisma } from "../db";
import type { Ctx } from "../session";
import { ensureSpace, footer, header, heading, keyValues, newDoc, para, table, toBuffer, contentWidth } from "../pdf";
import { CONDITION_RATINGS, JOB_STATUS, OPEN_JOB_STATUSES, PROPERTY_TYPES, URGENCY, labelOf } from "../constants";
import { prioritisedRepairs } from "../domain/maintenance";
import { formatDate, formatDateTime } from "../dates";
import { formatMoneyPlain } from "../money";
import { readUpload } from "../storage";

export async function surveyPdf(ctx: Ctx, opts: { inspectionId?: string; propertyId?: string }): Promise<{ buf: Buffer; name: string } | null> {
  const db = ctx.db;
  let inspection = opts.inspectionId
    ? await db.inspection.findUnique({ where: { id: opts.inspectionId }, include: { items: { include: { category: true }, orderBy: { sortOrder: "asc" } }, unit: true } })
    : null;
  const propertyId = inspection?.propertyId ?? opts.propertyId;
  if (!propertyId) return null;
  if (ctx.propertyIds && !ctx.propertyIds.includes(propertyId)) return null;
  if (!inspection) {
    inspection = await db.inspection.findFirst({
      where: { propertyId, status: "COMPLETED" },
      orderBy: { inspectedAt: "desc" },
      include: { items: { include: { category: true }, orderBy: { sortOrder: "asc" } }, unit: true },
    });
  }
  const property = await db.property.findUnique({ where: { id: propertyId }, include: { units: true } });
  if (!property) return null;
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const costs = ctx.can("maintenance.costs");
  const df = org.dateFormat;
  const cur = org.currency;

  const doc = newDoc();
  header(doc, org, "PROPERTY SURVEY", property.name);
  heading(doc, "Property");
  keyValues(doc, [
    ["Address", [property.address, property.city].filter(Boolean).join(", ")],
    ["Type", labelOf(PROPERTY_TYPES, property.type)],
    ["Units", String(property.units.length)],
    ["Year built", property.yearBuilt ? String(property.yearBuilt) : "-"],
    ["Size", property.size ? `${property.size} ${property.sizeUnit}` : "-"],
    ["GPS address", property.gpsAddress ?? "-"],
  ]);

  if (inspection) {
    heading(doc, "Inspection");
    keyValues(doc, [
      ["Title", inspection.title],
      ["Date", formatDate(inspection.inspectedAt ?? inspection.scheduledFor, df)],
      ["Inspector", inspection.inspectorName ?? "-"],
      ["Area", inspection.unit ? `Unit ${inspection.unit.unitNumber}` : "Whole property"],
      ["Overall condition", inspection.overallRating ? labelOf(CONDITION_RATINGS, inspection.overallRating) : "Not rated"],
      ["Status", inspection.status === "COMPLETED" ? "Completed" : "In progress (draft)"],
    ]);
    if (inspection.summary) para(doc, inspection.summary);

    const findings = prioritisedRepairs(inspection.items.map((i) => ({ ...i, category: i.category?.name ?? null })));
    heading(doc, "Prioritised repair list");
    table(
      doc,
      [
        { label: "#", width: 0.05 },
        { label: "Item", width: costs ? 0.4 : 0.5 },
        { label: "Condition", width: 0.13 },
        { label: "Priority", width: 0.13 },
        ...(costs ? [{ label: "Est. cost", width: 0.14, align: "right" as const }] : []),
        { label: "Notes", width: costs ? 0.15 : 0.19 },
      ],
      findings.map((f, i) => [
        String(i + 1),
        `${f.section}: ${f.label}`,
        f.rating ? labelOf(CONDITION_RATINGS, f.rating) : "-",
        labelOf(URGENCY, f.urgency),
        ...(costs ? [f.estimatedCost ? formatMoneyPlain(f.estimatedCost, cur) : "-"] : []),
        f.notes ?? "",
      ]),
      costs ? { totalRow: ["", "Estimated total", "", "", formatMoneyPlain(findings.reduce((s, f) => s + (f.estimatedCost ?? 0), 0), cur), ""] } : {},
    );

    heading(doc, "Full checklist");
    table(
      doc,
      [
        { label: "Section", width: 0.18 },
        { label: "Item", width: 0.37 },
        { label: "Condition", width: 0.13 },
        { label: "Notes", width: 0.32 },
      ],
      inspection.items.map((i) => [i.section, i.label, i.rating ? labelOf(CONDITION_RATINGS, i.rating) : "Not checked", i.notes ?? ""]),
    );

    // Photos
    const photos = await db.document.findMany({ where: { entityType: "INSPECTION", entityId: inspection.id, mimeType: { in: ["image/jpeg", "image/png"] } }, take: 12, orderBy: { createdAt: "asc" } });
    if (photos.length) {
      heading(doc, "Photos");
      const w = (contentWidth(doc) - 12) / 2;
      let col = 0;
      let rowTop = doc.y;
      for (const p of photos) {
        try {
          const img = await readUpload(ctx.orgId, p.storedName);
          if (col === 0) {
            ensureSpace(doc, 200);
            rowTop = doc.y;
          }
          const x = doc.page.margins.left + col * (w + 12);
          doc.image(img, x, rowTop, { fit: [w, 160], align: "center" });
          doc.font("Helvetica").fontSize(8).fillColor("#5b6475").text(p.caption ?? p.fileName, x, rowTop + 164, { width: w });
          col = (col + 1) % 2;
          if (col === 0) doc.y = rowTop + 185;
        } catch {
          /* skip unreadable images */
        }
      }
      if (col === 1) doc.y = rowTop + 185;
      doc.fillColor("#111");
    }
  } else {
    para(doc, "No completed inspection is recorded for this property yet.", { muted: true });
  }

  // Repair history
  const jobs = await db.maintenanceJob.findMany({ where: { propertyId }, include: { category: true, unit: true }, orderBy: { reportedAt: "desc" } });
  const open = jobs.filter((j) => OPEN_JOB_STATUSES.includes(j.status as never));
  heading(doc, `Open repairs (${open.length})`);
  table(
    doc,
    [
      { label: "Ref", width: 0.1 },
      { label: "Repair", width: 0.42 },
      { label: "Urgency", width: 0.14 },
      { label: "Status", width: 0.16 },
      { label: "Reported", width: 0.18 },
    ],
    open.map((j) => [j.reference, `${j.title}${j.unit ? ` (Unit ${j.unit.unitNumber})` : ""}`, labelOf(URGENCY, j.urgency), labelOf(JOB_STATUS, j.status), formatDate(j.reportedAt, df)]),
  );
  if (costs) {
    const done = jobs.filter((j) => j.status === "COMPLETED" || j.status === "CLOSED");
    const byCat = new Map<string, { n: number; cost: number }>();
    for (const j of done) {
      const k = j.category?.name ?? "Uncategorised";
      const v = byCat.get(k) ?? { n: 0, cost: 0 };
      v.n++;
      v.cost += j.actualCost ?? 0;
      byCat.set(k, v);
    }
    heading(doc, "Repair history by category (lifetime)");
    const rows = [...byCat.entries()].sort((a, b) => b[1].cost - a[1].cost);
    table(
      doc,
      [
        { label: "Category", width: 0.5 },
        { label: "Repairs done", width: 0.2, align: "right" },
        { label: "Total cost", width: 0.3, align: "right" },
      ],
      rows.map(([k, v]) => [k, String(v.n), formatMoneyPlain(v.cost, cur)]),
      { totalRow: ["Lifetime repair cost", String(done.length), formatMoneyPlain(done.reduce((s, j) => s + (j.actualCost ?? 0), 0), cur)] },
    );
  }
  footer(doc, `Survey report generated ${formatDateTime(new Date(), org.timezone)} · ${org.name}`);
  return { buf: await toBuffer(doc), name: `survey-${property.name}.pdf` };
}
