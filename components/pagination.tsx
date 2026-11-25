import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PAGE_SIZE } from "@/lib/query";

export function Pagination({ page, total, params }: { page: number; total: number; params: Record<string, string | string[] | undefined> }) {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (typeof v === "string" && k !== "page") q.set(k, v);
    q.set("page", String(p));
    return `?${q.toString()}`;
  };
  return (
    <nav className="mt-4 flex items-center justify-between gap-2 no-print" aria-label="Pages">
      <p className="text-muted-foreground text-sm">
        Page {page} of {pages} · {total} records
      </p>
      <div className="flex gap-2">
        {page > 1 && (
          <Button asChild variant="outline">
            <Link href={href(page - 1)}>Previous</Link>
          </Button>
        )}
        {page < pages && (
          <Button asChild variant="outline">
            <Link href={href(page + 1)}>Next</Link>
          </Button>
        )}
      </div>
    </nav>
  );
}
