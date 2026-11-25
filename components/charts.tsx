"use client";
// Charts (recharts). Palette: validated categorical slots 1 (blue) and 2 (orange); a table view
// of the same numbers is always shown next to each chart, and every chart has a legend + tooltip.
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, Line, LineChart } from "recharts";

export { SERIES } from "@/lib/chart-colors";

function compact(v: number) {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${(v / 1_000).toFixed(a >= 10_000 ? 0 : 1)}k`;
  return String(v);
}

type Row = { label: string } & Record<string, number | string>;

export function GroupedBars({ data, series, currency, height = 280 }: { data: Row[]; series: { key: string; name: string; color: string }[]; currency: string; height?: number }) {
  const fmt = (v: number) => `${currency} ${v.toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={`Bar chart of ${series.map((s) => s.name).join(" and ")} by month. The same numbers are in the table below.`}>
      <ResponsiveContainer>
        <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: "currentColor", opacity: 0.7 }} />
          <YAxis tickFormatter={compact} tickLine={false} axisLine={false} fontSize={12} width={44} tick={{ fill: "currentColor", opacity: 0.7 }} />
          <Tooltip
            cursor={{ fill: "currentColor", fillOpacity: 0.05 }}
            formatter={(v, name) => [fmt(Number(v)), String(name)]}
            contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--popover)", color: "var(--popover-foreground)", fontSize: 13 }}
          />
          <Legend itemSorter={null} iconType="circle" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span className="text-foreground">{v}</span>} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendLine({ data, series, currency, height = 240 }: { data: Row[]; series: { key: string; name: string; color: string }[]; currency: string; height?: number }) {
  const fmt = (v: number) => `${currency} ${v.toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={`Line chart of ${series.map((s) => s.name).join(" and ")} over time.`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: "currentColor", opacity: 0.7 }} />
          <YAxis tickFormatter={compact} tickLine={false} axisLine={false} fontSize={12} width={44} tick={{ fill: "currentColor", opacity: 0.7 }} />
          <Tooltip formatter={(v, name) => [fmt(Number(v)), String(name)]} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--popover)", fontSize: 13 }} />
          <Legend itemSorter={null} iconType="circle" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span className="text-foreground">{v}</span>} />
          {series.map((s) => (
            <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} activeDot={{ r: 6 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
