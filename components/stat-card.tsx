import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = "default",
  href,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "good" | "bad" | "warn";
  href?: string;
}) {
  const body = (
    <div className={cn("bg-card h-full min-w-0 rounded-xl border p-3 shadow-xs transition-colors sm:p-4", href && "hover:border-primary/40 hover:bg-accent/30")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-muted-foreground text-sm font-medium">{label}</p>
        {Icon && (
          <Icon
            className={cn(
              "size-5",
              tone === "good" && "text-success",
              tone === "bad" && "text-destructive",
              tone === "warn" && "text-warning-foreground",
              tone === "default" && "text-muted-foreground",
            )}
          />
        )}
      </div>
      <p className={cn("mt-2 text-lg font-bold break-words tabular-nums sm:text-2xl", tone === "bad" && "text-destructive")}>{value}</p>
      {sub && <div className="text-muted-foreground mt-1 text-xs">{sub}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className="block min-w-0">
      {body}
    </Link>
  ) : (
    body
  );
}
