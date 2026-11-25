// Notification layer. Every attempt on every channel is written to the Notification table with
// SENT / FAILED / SKIPPED and a reason, so nothing is silently dropped. A dedupe key makes
// scheduled reminders idempotent: running the reminder job twice never sends twice.
import { prisma, Prisma } from "../db";
import { env } from "../env";
import { sendEmail, sendText, textProvider, type DeliveryResult, type EmailMessage } from "./channels";

export type NotificationType =
  | "RENT_DUE"
  | "RENT_OVERDUE"
  | "LEASE_EXPIRY"
  | "INSURANCE_RENEWAL"
  | "INSPECTION_DUE"
  | "MAINTENANCE_DUE"
  | "MAINTENANCE_UPDATE"
  | "PAYMENT_RECEIVED"
  | "SYSTEM"
  | "BACKUP";

export type Channel = "IN_APP" | "EMAIL" | "SMS" | "WHATSAPP";

export type NotifyInput = {
  orgId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Path inside the app, e.g. /leases/abc */
  link?: string;
  /** Same key + channel + recipient is only ever delivered once. */
  dedupeKey?: string;
  /** Staff users: in-app notification, plus email when the org and user allow it. */
  userIds?: string[];
  /** Skip email for staff even if enabled (e.g. low-value updates). */
  inAppOnly?: boolean;
  /** People outside the app (tenants). */
  external?: { email?: string | null; phone?: string | null; name?: string; textBody?: string };
  attachments?: EmailMessage["attachments"];
};

type Outcome = { channel: Channel; recipient: string | null; status: DeliveryResult["status"] | "DUPLICATE"; error?: string };

/** Insert the log row first (claims the dedupe key), then deliver, then record the result. */
async function deliver(
  base: { orgId: string; type: string; title: string; body: string; link?: string; userId?: string | null },
  channel: Channel,
  recipient: string | null,
  key: string | undefined,
  send: () => Promise<DeliveryResult>,
): Promise<Outcome> {
  // Skip known duplicates up front so the unique-index violation (still caught below for races) stays rare.
  if (key && (await prisma.notification.count({ where: { organizationId: base.orgId, channel, dedupeKey: key } }))) return { channel, recipient, status: "DUPLICATE" };
  let row;
  try {
    row = await prisma.notification.create({
      data: {
        organizationId: base.orgId,
        userId: base.userId ?? null,
        channel,
        type: base.type,
        recipient,
        title: base.title,
        body: base.body,
        link: base.link ?? null,
        status: "PENDING",
        dedupeKey: key ?? null,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { channel, recipient, status: "DUPLICATE" };
    throw e;
  }
  const r = await send();
  await prisma.notification.update({
    where: { id: row.id },
    data: { status: r.status, error: r.error ?? null, sentAt: r.status === "SENT" ? new Date() : null },
  });
  return { channel, recipient, status: r.status, error: r.error };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function emailHtml(orgName: string, title: string, body: string, link?: string) {
  const url = link ? `${env.appUrl.replace(/\/$/, "")}${link}` : null;
  const paragraphs = body
    .split(/\n+/)
    .map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:10px;border:1px solid #e3e8ee">
<tr><td style="padding:20px 24px;border-bottom:1px solid #e3e8ee;font-weight:bold;font-size:15px">${escapeHtml(orgName)}</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:18px;margin:0 0 16px">${escapeHtml(title)}</h1>${paragraphs}
${url ? `<p style="margin:20px 0 0"><a href="${escapeHtml(url)}" style="background:#1d5fbf;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block">Open in PropertyDesk</a></p>` : ""}
</td></tr></table>
<p style="font-size:12px;color:#7b8794;margin-top:12px">Sent by PropertyDesk on behalf of ${escapeHtml(orgName)}.</p>
</td></tr></table></body></html>`;
}

export async function notify(n: NotifyInput): Promise<Outcome[]> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: n.orgId }, select: { name: true, emailStaffReminders: true } });
  const out: Outcome[] = [];
  const base = { orgId: n.orgId, type: n.type, title: n.title, body: n.body, link: n.link };
  const html = emailHtml(org.name, n.title, n.body, n.link);

  if (n.userIds?.length) {
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(n.userIds)] }, organizationId: n.orgId, active: true },
      select: { id: true, email: true, emailNotifications: true },
    });
    for (const u of users) {
      const key = n.dedupeKey ? `${n.dedupeKey}:${u.id}` : undefined;
      out.push(await deliver({ ...base, userId: u.id }, "IN_APP", null, key, async () => ({ status: "SENT" })));
      if (!n.inAppOnly && org.emailStaffReminders && u.emailNotifications) {
        out.push(await deliver({ ...base, userId: u.id }, "EMAIL", u.email, key, () => sendEmail({ to: u.email, subject: n.title, text: n.body + (n.link ? `\n\n${env.appUrl}${n.link}` : ""), html })));
      }
    }
  }

  if (n.external) {
    const key = n.dedupeKey ? `${n.dedupeKey}:ext` : undefined;
    const extBase = { ...base, link: undefined };
    const text = n.external.textBody ?? `${n.title}. ${n.body}`;
    if (n.external.email) {
      out.push(
        await deliver(extBase, "EMAIL", n.external.email, key, () =>
          sendEmail({ to: n.external!.email!, subject: n.title, text: n.body, html: emailHtml(org.name, n.title, n.body), attachments: n.attachments }),
        ),
      );
    }
    if (n.external.phone) {
      out.push(await deliver(extBase, "SMS", n.external.phone, key, () => sendText("SMS", n.external!.phone!, text)));
      if (textProvider("WHATSAPP")) out.push(await deliver(extBase, "WHATSAPP", n.external.phone, key, () => sendText("WHATSAPP", n.external!.phone!, text)));
    }
  }
  return out;
}

/** Active staff who should hear about something. Caretakers only for their assigned properties. */
export async function staffFor(orgId: string, opts: { finance?: boolean; propertyId?: string | null; extra?: (string | null | undefined)[] } = {}) {
  const users = await prisma.user.findMany({
    where: {
      organizationId: orgId,
      active: true,
      OR: [
        { role: { in: ["OWNER", "MANAGER"] } },
        ...(!opts.finance && opts.propertyId ? [{ role: "CARETAKER", assignments: { some: { propertyId: opts.propertyId } } }] : []),
      ],
    },
    select: { id: true },
  });
  return [...new Set([...users.map((u) => u.id), ...((opts.extra ?? []).filter(Boolean) as string[])])];
}
