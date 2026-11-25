import { History } from "lucide-react";
import { ListToolbar } from "@/components/list-toolbar";
import { EmptyState } from "@/components/empty-state";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/session";
import { ci, pageOf, sp, type SearchParams } from "@/lib/query";
import { formatDateTime, parseDateOnly, addDays } from "@/lib/dates";

export const metadata = { title: "Audit log" };

const ACTIONS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "warning" | "success" | "info" | "outline" }> = {
  CREATE: { label: "Added", variant: "success" },
  UPDATE: { label: "Changed", variant: "info" },
  DELETE: { label: "Deleted", variant: "destructive" },
  LOGIN: { label: "Signed in", variant: "secondary" },
  LOGIN_FAILED: { label: "Sign-in failed", variant: "warning" },
  LOGOUT: { label: "Signed out", variant: "secondary" },
  EXPORT: { label: "Exported", variant: "outline" },
  IMPORT: { label: "Imported", variant: "outline" },
  BACKUP: { label: "Backup", variant: "outline" },
  RESTORE: { label: "Restore", variant: "warning" },
  SETTINGS: { label: "Settings", variant: "info" },
};

function Changes({ json }: { json: string | null }) {
  if (!json) return null;
  let changes: Record<string, [unknown, unknown]>;
  try {
    changes = JSON.parse(json);
  } catch {
    return null;
  }
  const entries = Object.entries(changes);
  if (!entries.length) return null;
  const show = (v: unknown) => {
    if (v === null || v === undefined || v === "") return "empty";
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(v)) return v.slice(0, 10);
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  };
  return (
    <details className="mt-1">
      <summary className="text-primary cursor-pointer text-xs">
        {entries.length} field{entries.length === 1 ? "" : "s"} changed
      </summary>
      <ul className="mt-1 space-y-0.5 text-xs">
        {entries.map(([k, [a, b]]) => (
          <li key={k} className="break-words">
            <span className="font-medium">{k}</span>: <span className="text-muted-foreground line-through">{show(a)}</span> → {show(b)}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("audit.view");
  const params = await searchParams;
  const { page, skip, take } = pageOf(params);
  const q = sp(params, "q");
  const from = parseDateOnly(sp(params, "from"));
  const to = parseDateOnly(sp(params, "to"));
  const where = {
    ...(sp(params, "action") ? { action: sp(params, "action") } : {}),
    ...(sp(params, "user") ? { userId: sp(params, "user") } : {}),
    ...(sp(params, "entity") ? { entityType: sp(params, "entity") } : {}),
    ...(q ? { OR: [{ summary: ci(q) }, { userName: ci(q) }, { ip: ci(q) }] } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: addDays(to, 1) } : {}) } } : {}),
  };
  const [rows, total, users, entities] = await Promise.all([
    ctx.db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    ctx.db.auditLog.count({ where }),
    ctx.db.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.auditLog.groupBy({ by: ["entityType"], orderBy: { entityType: "asc" } }),
  ]);
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">Every change, sign-in, import, export and backup is recorded here and cannot be edited. Times are in {ctx.org.timezone}.</p>
      <ListToolbar
        searchPlaceholder="Search what happened, who or IP…"
        filters={[
          { name: "action", label: "Action", options: Object.entries(ACTIONS).map(([v, a]) => ({ value: v, label: a.label })) },
          { name: "user", label: "Person", options: users.map((u) => ({ value: u.id, label: u.name })) },
          { name: "entity", label: "Record", options: entities.map((e) => ({ value: e.entityType, label: e.entityType })) },
        ]}
      />
      <form className="flex flex-wrap items-end gap-2 text-sm" method="get">
        {Object.entries(params).map(([k, v]) => (typeof v === "string" && !["from", "to", "page"].includes(k) ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <label className="flex flex-col gap-1">
          From
          <input type="date" name="from" defaultValue={sp(params, "from")} className="border-input bg-background h-9 rounded-md border px-2" />
        </label>
        <label className="flex flex-col gap-1">
          To
          <input type="date" name="to" defaultValue={sp(params, "to")} className="border-input bg-background h-9 rounded-md border px-2" />
        </label>
        <button className="border-input hover:bg-accent h-9 rounded-md border px-3">Apply dates</button>
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={History} title="Nothing found" description="Try a different filter." />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>What</TableHead>
                <TableHead className="hidden lg:table-cell">IP address</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="align-top text-sm whitespace-nowrap">{formatDateTime(r.createdAt, ctx.org.timezone)}</TableCell>
                  <TableCell className="align-top text-sm">{r.userName ?? "System"}</TableCell>
                  <TableCell className="max-w-xl align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={ACTIONS[r.action]?.variant ?? "outline"}>{ACTIONS[r.action]?.label ?? r.action}</Badge>
                      <span className="text-sm">{r.summary}</span>
                    </div>
                    <Changes json={r.changes} />
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden align-top text-xs lg:table-cell">{r.ip ?? ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <Pagination page={page} total={total} params={params} />
    </div>
  );
}
