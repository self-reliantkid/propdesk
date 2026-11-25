import { Mail, MessageSquare, Play, Send, Smartphone } from "lucide-react";
import { ListToolbar } from "@/components/list-toolbar";
import { ActionButton } from "@/components/action-button";
import { EmptyState } from "@/components/empty-state";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePagePermission } from "@/lib/session";
import { ci, pageOf, sp, type SearchParams } from "@/lib/query";
import { formatDateTime } from "@/lib/dates";
import { emailConfigured, textProvider } from "@/lib/notify/channels";
import { runRemindersNow, sendTestEmail } from "./actions";

export const metadata = { title: "Notification log" };

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = { SENT: "default", PENDING: "outline", SKIPPED: "secondary", FAILED: "destructive" };
const TYPES = ["RENT_DUE", "RENT_OVERDUE", "PAYMENT_RECEIVED", "LEASE_EXPIRY", "INSURANCE_RENEWAL", "INSPECTION_DUE", "MAINTENANCE_DUE", "MAINTENANCE_UPDATE", "SYSTEM", "BACKUP"];
const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export default async function NotificationLog({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePagePermission("settings.manage");
  const params = await searchParams;
  const { page, skip, take } = pageOf(params);
  const q = sp(params, "q");
  const where = {
    ...(sp(params, "channel") ? { channel: sp(params, "channel") } : {}),
    ...(sp(params, "status") ? { status: sp(params, "status") } : {}),
    ...(sp(params, "type") ? { type: sp(params, "type") } : {}),
    ...(q ? { OR: [{ title: ci(q) }, { recipient: ci(q) }] } : {}),
  };
  const [rows, total, org, failed] = await Promise.all([
    ctx.db.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { user: { select: { name: true } } } }),
    ctx.db.notification.count({ where }),
    prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { lastDailyRunAt: true, remindTenants: true, emailStaffReminders: true } }),
    ctx.db.notification.count({ where: { status: "FAILED", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
  ]);
  const channels = [
    { icon: Mail, name: "Email", ok: emailConfigured(), detail: emailConfigured() ? `SMTP ${env.smtp.host}` : "Not set up: add SMTP settings to the server's .env file" },
    { icon: Smartphone, name: "SMS", ok: !!textProvider("SMS"), detail: textProvider("SMS") ? `Provider: ${env.smsProvider}` : "Not set up (SMS_PROVIDER)" },
    { icon: MessageSquare, name: "WhatsApp", ok: !!textProvider("WHATSAPP"), detail: textProvider("WHATSAPP") ? `Provider: ${env.whatsappProvider}` : "Not set up (WHATSAPP_PROVIDER)" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Channels</CardTitle>
            <CardDescription>In-app notifications always work. Other channels need settings on the server.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {channels.map((c) => (
              <div key={c.name} className="flex items-center gap-3">
                <c.icon className="text-muted-foreground size-4" />
                <span className="w-20 text-sm font-medium">{c.name}</span>
                <Badge variant={c.ok ? "default" : "secondary"}>{c.ok ? "On" : "Off"}</Badge>
                <span className="text-muted-foreground truncate text-sm">{c.detail}</span>
              </div>
            ))}
            <ActionButton action={sendTestEmail} label="Send a test email to me" variant="outline" size="sm" icon={<Send />}>
              Send a test email to me
            </ActionButton>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Daily reminders</CardTitle>
            <CardDescription>
              Run automatically every morning by the background worker. Tenants are {org.remindTenants ? "" : "not "}contacted; staff emails are {org.emailStaffReminders ? "on" : "off"} (change in Organisation settings).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              Last run: <strong>{org.lastDailyRunAt ? formatDateTime(org.lastDailyRunAt, ctx.org.timezone) : "never"}</strong>
            </p>
            {failed > 0 && <p className="text-destructive">{failed} message{failed === 1 ? "" : "s"} failed in the last 7 days. Filter by “Failed” below to see why.</p>}
            <ActionButton action={runRemindersNow} label="Run reminders now" variant="outline" size="sm" icon={<Play />}>
              Run reminders now
            </ActionButton>
          </CardContent>
        </Card>
      </div>
      <ListToolbar
        searchPlaceholder="Search title or recipient…"
        filters={[
          { name: "channel", label: "Channel", options: ["IN_APP", "EMAIL", "SMS", "WHATSAPP"].map((v) => ({ value: v, label: v === "IN_APP" ? "In-app" : pretty(v) })) },
          { name: "status", label: "Status", options: ["SENT", "SKIPPED", "FAILED", "PENDING"].map((v) => ({ value: v, label: pretty(v) })) },
          { name: "type", label: "Type", options: TYPES.map((v) => ({ value: v, label: pretty(v) })) },
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState title="Nothing logged yet" description="Every reminder and message, on every channel, is recorded here with its result." />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Message</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((n) => (
                <TableRow key={n.id}>
                  <TableCell className="text-sm whitespace-nowrap">{formatDateTime(n.createdAt, ctx.org.timezone)}</TableCell>
                  <TableCell className="text-sm">{n.channel === "IN_APP" ? "In-app" : pretty(n.channel)}</TableCell>
                  <TableCell className="text-sm">{n.user?.name ?? n.recipient ?? "—"}</TableCell>
                  <TableCell className="max-w-md">
                    <p className="truncate text-sm font-medium">{n.title}</p>
                    <p className="text-muted-foreground text-xs">{pretty(n.type)}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[n.status] ?? "outline"}>{pretty(n.status)}</Badge>
                    {n.error && <p className="text-muted-foreground mt-1 max-w-xs text-xs">{n.error}</p>}
                  </TableCell>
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
