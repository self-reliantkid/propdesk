import Link from "next/link";
import { ClipboardCheck, FileText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/session";
import { formatDate, todayIn } from "@/lib/dates";
import { REPORT_KINDS, allowedKinds } from "@/lib/reports/data";
import { ReportForm } from "./report-form";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const ctx = await requirePagePermission("reports.operational");
  const today = todayIn(ctx.org.timezone);
  const kinds = allowedKinds(ctx.can);
  const [properties, first, surveys] = await Promise.all([
    ctx.db.property.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.lease.findFirst({ orderBy: { startDate: "asc" }, select: { startDate: true } }),
    ctx.can("inspection.view")
      ? ctx.db.inspection.findMany({ where: { status: "COMPLETED" }, orderBy: { inspectedAt: "desc" }, take: 8, include: { property: { select: { name: true } }, unit: { select: { unitNumber: true } } } })
      : [],
  ]);
  const y = today.getUTCFullYear();
  const firstYear = Math.min(first?.startDate.getUTCFullYear() ?? y, y);
  const years = Array.from({ length: y - firstYear + 1 }, (_, i) => y - i);
  const options = [
    { value: "pack", label: `Full report (${kinds.map((k) => REPORT_KINDS[k].label.toLowerCase()).join(", ")})` },
    ...kinds.map((k) => ({ value: k, label: REPORT_KINDS[k].label })),
  ];

  return (
    <>
      <PageHeader title="Reports" description="Monthly and yearly reports to print, share with owners or open in Excel." />
      <Card>
        <CardHeader>
          <CardTitle>Create a report</CardTitle>
          <CardDescription>Choose a report and a period. The PDF opens in a new tab; Excel and CSV download straight away.</CardDescription>
        </CardHeader>
        <CardContent>
          <ReportForm kinds={options} properties={properties.map((p) => ({ value: p.id, label: p.name }))} years={years} thisMonth={today.toISOString().slice(0, 7)} thisYear={y} />
        </CardContent>
      </Card>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {kinds.map((k) => (
          <Card key={k} className="gap-2 py-4">
            <CardHeader className="px-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="text-primary size-4" /> {REPORT_KINDS[k].label}
              </CardTitle>
              <CardDescription>{REPORT_KINDS[k].description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-x-3 gap-y-1 px-4 text-sm">
              <a className="text-primary hover:underline" href={`/api/reports?kind=${k}&range=month&month=${today.toISOString().slice(0, 7)}`} target="_blank" rel="noreferrer">
                This month (PDF)
              </a>
              <a className="text-primary hover:underline" href={`/api/reports?kind=${k}&range=year&year=${y}`} target="_blank" rel="noreferrer">
                This year (PDF)
              </a>
            </CardContent>
          </Card>
        ))}
      </div>
      {ctx.can("inspection.view") && (
        <Card className="mt-4">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="size-4" /> Property survey reports
              </CardTitle>
              <CardDescription>Condition reports from completed inspections, with findings and photos.</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/inspections">All inspections</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {surveys.length === 0 ? (
              <p className="text-muted-foreground text-sm">No completed inspections yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {surveys.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{s.title}</span> · {s.property.name}
                      {s.unit ? ` ${s.unit.unitNumber}` : ""} · {formatDate(s.inspectedAt, ctx.org.dateFormat)}
                    </span>
                    <a className="text-primary hover:underline" href={`/api/reports/survey?inspectionId=${s.id}`} target="_blank" rel="noreferrer">
                      Survey PDF
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
