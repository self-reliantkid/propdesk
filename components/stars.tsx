import { Star } from "lucide-react";

export function Stars({ value, max = 5 }: { value: number | null; max?: number }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground text-sm">Not rated</span>;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value.toFixed(1)} out of ${max}`}>
      {Array.from({ length: max }).map((_, i) => (
        <Star key={i} className={`size-4 ${i < Math.round(value) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
      ))}
      <span className="ml-1 text-sm">{value.toFixed(1)}</span>
    </span>
  );
}
