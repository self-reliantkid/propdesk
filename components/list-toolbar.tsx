"use client";
// Search / filter / sort controls that write to the URL so lists are filtered on the server
// and filters survive refresh and sharing.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search, X, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

type Filter = {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  /** value used when the URL has none; hides the "all" option */ defaultValue?: string;
};

export function ListToolbar({
  searchPlaceholder = "Search…",
  filters = [],
  sorts,
  search = true,
}: {
  search?: boolean;
  searchPlaceholder?: string;
  filters?: Filter[];
  sorts?: { value: string; label: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [pending, start] = useTransition();

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`));
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== q) update("q", q);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = filters.some((f) => params.get(f.name)) || params.get("q");

  return (
    <div
      className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center no-print"
      role="search"
    >
      {search && (
        <div className="relative sm:w-72">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9"
            aria-label="Search"
          />
          {pending && (
            <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />
          )}
        </div>
      )}
      {filters.map((f) => (
        <NativeSelect
          key={f.name}
          aria-label={f.label}
          value={params.get(f.name) ?? f.defaultValue ?? ""}
          onChange={(e) => update(f.name, e.target.value)}
          className="sm:w-48"
        >
          {f.defaultValue === undefined && (
            <option value="">{f.label}: all</option>
          )}
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      ))}
      {sorts && (
        <NativeSelect
          aria-label="Sort by"
          value={params.get("sort") ?? sorts[0].value}
          onChange={(e) => update("sort", e.target.value)}
          className="sm:w-48"
        >
          {sorts.map((s) => (
            <option key={s.value} value={s.value}>
              Sort: {s.label}
            </option>
          ))}
        </NativeSelect>
      )}
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setQ("");
            start(() => router.replace(pathname));
          }}
        >
          <X /> Clear
        </Button>
      )}
    </div>
  );
}
