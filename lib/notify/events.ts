// Notifications triggered by things people do in the app.
import { prisma, scopedDb } from "../db";
import { formatMoneyPlain } from "../money";
import { formatDate } from "../dates";
import { receiptPdf } from "../reports/receipt";
import { notify, staffFor } from "./index";

/** Sends the tenant their receipt (PDF by email, short SMS) after a payment is recorded. */
export async function notifyPaymentReceived(orgId: string, paymentId: string) {
  try {
    const db = scopedDb(orgId);
    const p = await db.payment.findUnique({
      where: { id: paymentId },
      include: { tenant: true, lease: { include: { unit: { include: { property: { select: { name: true } } } } } } },
    });
    if (!p) return [];
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const pdf = p.tenant.email ? await receiptPdf(db, orgId, paymentId) : null;
    const amount = formatMoneyPlain(p.amount, org.currency);
    return await notify({
      orgId,
      type: "PAYMENT_RECEIVED",
      title: `Receipt ${p.receiptNo} from ${org.name}`,
      body: `Dear ${p.tenant.fullName},\nWe have received your payment of ${amount} on ${formatDate(p.paidAt, org.dateFormat)} for ${p.lease.unit.property.name}, unit ${p.lease.unit.unitNumber}. Your receipt is attached.\nThank you.`,
      dedupeKey: `receipt:${p.id}`,
      external: {
        email: p.tenant.email,
        phone: p.tenant.phone,
        textBody: `${org.name}: payment of ${amount} received on ${formatDate(p.paidAt, org.dateFormat)}. Receipt ${p.receiptNo}. Thank you.`,
      },
      attachments: pdf ? [{ filename: `${pdf.receiptNo}.pdf`, content: pdf.buf, contentType: "application/pdf" }] : undefined,
    });
  } catch (e) {
    console.error("notifyPaymentReceived failed", e);
    return [];
  }
}

/** In-app note to staff when a repair is logged or changes status (not to the person who did it). */
export async function notifyJobChanged(orgId: string, jobId: string, summary: string, actorId?: string | null) {
  try {
    const job = await prisma.maintenanceJob.findFirst({ where: { id: jobId, organizationId: orgId }, select: { propertyId: true, assignedUserId: true, urgency: true } });
    if (!job) return [];
    const users = (await staffFor(orgId, { propertyId: job.propertyId, extra: [job.assignedUserId] })).filter((u) => u !== actorId);
    return await notify({
      orgId,
      type: "MAINTENANCE_UPDATE",
      title: summary,
      body: summary,
      link: `/maintenance/${jobId}`,
      userIds: users,
      inAppOnly: job.urgency !== "EMERGENCY",
    });
  } catch (e) {
    console.error("notifyJobChanged failed", e);
    return [];
  }
}
