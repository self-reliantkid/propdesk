import Link from "next/link";
import { Bell, BellRing, CalendarClock, CheckCheck, FileWarning, Hammer, Home, ShieldAlert, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ActionButton } from "@/components/action-button";
import { Pagination } from "@/components/pagination";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/session";
import { pageOf, sp, type SearchParams } from "@/lib/query";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { markAllRead } from "./actions";

export const metadata = { title: "Notifications" };

const ICONS: Record<string, LucideIcon> = {
  RENT_DUE: Wallet,
  RENT_OVERDUE: FileWarning,
  PAYMENT_RECEIVED: Wallet,
  LEASE_EXPIRY: Home,
  INSURANCE_RENEWAL: ShieldAlert,
  INSPECTION_DUE: CalendarClock,
  MAINTENANCE_DUE: CalendarClock,
  MAINTENANCE_UPDATE: Hammer,
};

export default async function NotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("notification.view");
  const params = await searchParams;
  const unreadOnly = sp(params, "show") === "unread";
  const { page, skip, take } = pageOf(params);
  const where = { userId: ctx.user.id, channel: "IN_APP", ...(unreadOnly ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([
    ctx.db.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    ctx.db.notification.count({ where }),
    ctx.db.notification.count({ where: { userId: ctx.user.id, channel: "IN_APP", readAt: null } }),
  ]);

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Reminders and updates for you. Reminders are checked every morning."
        actions={unread > 0 && <ActionButton action={markAllRead} label="Mark all as read" variant="outline" size="lg" icon={<CheckCheck />}>Mark all as read</ActionButton>}
      />
      <div className="mb-4 flex gap-2" role="tablist" aria-label="Show">
        <Button asChild variant={unreadOnly ? "ghost" : "secondary"} size="sm">
          <Link href="/notifications" aria-current={!unreadOnly ? "page" : undefined}>All</Link>
        </Button>
        <Button asChild variant={unreadOnly ? "secondary" : "ghost"} size="sm">
          <Link href="/notifications?show=unread" aria-current={unreadOnly ? "page" : undefined}>Unread ({unread})</Link>
        </Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={Bell} title={unreadOnly ? "You're all caught up" : "No notifications yet"} description="Rent, lease, insurance and inspection reminders will appear here." />
      ) : (
        <Card className="divide-y py-0">
          {items.map((n) => {
            const Icon = ICONS[n.type] ?? BellRing;
            return (
              <a key={n.id} href={`/notifications/${n.id}/open`} className={cn("hover:bg-muted/50 flex gap-3 px-4 py-3", !n.readAt && "bg-primary/5")}>
                <div className={cn("mt-0.5 rounded-full p-2", n.readAt ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary")}>
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className={cn("text-sm", !n.readAt && "font-semibold")}>{n.title}</p>
                    {!n.readAt && <span className="bg-primary mt-1.5 size-2 shrink-0 rounded-full" aria-label="Unread" />}
                  </div>
                  {n.body !== n.title && <p className="text-muted-foreground mt-0.5 line-clamp-3 text-sm whitespace-pre-line">{n.body}</p>}
                  <p className="text-muted-foreground mt-1 text-xs">{formatDateTime(n.createdAt, ctx.org.timezone)}</p>
                </div>
              </a>
            );
          })}
        </Card>
      )}
      <Pagination page={page} total={total} params={params} />
    </>
  );
}
