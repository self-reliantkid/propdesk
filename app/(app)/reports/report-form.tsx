"use client";
import { useState } from "react";
import { FileDown, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";

type Opt = { value: string; label: string };

export function ReportForm({ kinds, properties, years, thisMonth, thisYear }: { kinds: Opt[]; properties: Opt[]; years: number[]; thisMonth: string; thisYear: number }) {
  const [kind, setKind] = useState(kinds[0]?.value ?? "pack");
  const [range, setRange] = useState<"month" | "year">("month");
  const [month, setMonth] = useState(thisMonth);
  const [year, setYear] = useState(String(thisYear));
  const [property, setProperty] = useState("");
  const href = (format: string) => {
    const q = new URLSearchParams({ kind, range, format });
    if (range === "month") q.set("month", month);
    else q.set("year", year);
    if (property) q.set("property", property);
    return `/api/reports?${q.toString()}`;
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="r-kind">Report</Label>
          <NativeSelect id="r-kind" value={kind} onChange={(e) => setKind((e.target as unknown as HTMLSelectElement).value)}>
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 text-sm font-medium">Period</legend>
          <div className="bg-muted flex rounded-lg p-1">
            {(["month", "year"] as const).map((r) => (
              <label key={r} className={`flex-1 cursor-pointer rounded-md px-3 py-1.5 text-center text-sm font-medium ${range === r ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
                <input type="radio" name="range" value={r} checked={range === r} onChange={() => setRange(r)} className="sr-only" />
                {r === "month" ? "Monthly" : "Yearly"}
              </label>
            ))}
          </div>
        </fieldset>
        {range === "month" ? (
          <div className="space-y-1.5">
            <Label htmlFor="r-month">Month</Label>
            <Input id="r-month" type="month" value={month} max={thisMonth} onChange={(e) => setMonth(e.target.value)} />
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="r-year">Year</Label>
            <NativeSelect id="r-year" value={year} onChange={(e) => setYear((e.target as unknown as HTMLSelectElement).value)}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="r-property">Property</Label>
          <NativeSelect id="r-property" value={property} onChange={(e) => setProperty((e.target as unknown as HTMLSelectElement).value)}>
            <option value="">All properties</option>
            {properties.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="lg">
          <a href={href("pdf")} target="_blank" rel="noreferrer">
            <FileText /> Open PDF
          </a>
        </Button>
        <Button asChild size="lg" variant="outline">
          <a href={href("xlsx")}>
            <FileSpreadsheet /> Download Excel
          </a>
        </Button>
        <Button asChild size="lg" variant="outline">
          <a href={href("csv")}>
            <FileDown /> Download CSV
          </a>
        </Button>
      </div>
    </div>
  );
}
