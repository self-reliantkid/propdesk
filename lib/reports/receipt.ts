import { prisma, type ScopedDb } from "../db";
import { footer, header, keyValues, newDoc, para, table, toBuffer } from "../pdf";
import { summarizeBalance } from "../domain/rent";
import { formatDate, formatDateTime, todayIn } from "../dates";
import { formatMoneyPlain } from "../money";
import { PAYMENT_METHODS, labelOf } from "../constants";

export async function receiptPdf(db: ScopedDb, orgId: string, paymentId: string): Promise<{ buf: Buffer; receiptNo: string } | null> {
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: { tenant: true, recordedBy: { select: { name: true } }, lease: { include: { unit: { include: { property: true } }, charges: true, payments: true } } },
  });
  if (!payment) return null;
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
  const cur = org.currency;
  const df = org.dateFormat;
  // Balance immediately after this payment (payments up to and including this one)
  const paymentsUpTo = payment.lease.payments.filter((p) => p.createdAt <= payment.createdAt);
  const after = summarizeBalance(payment.lease.charges, paymentsUpTo, todayIn(org.timezone, payment.createdAt > new Date() ? new Date() : payment.createdAt));

  const doc = newDoc();
  header(doc, org, "RECEIPT", payment.receiptNo);
  if (payment.voided) {
    doc.font("Helvetica-Bold").fontSize(22).fillColor("#c0392b").text("CANCELLED", { align: "center" });
    para(doc, `Reason: ${payment.voidReason ?? ""}`, { muted: true });
    doc.moveDown();
  }
  keyValues(doc, [
    ["Receipt number", payment.receiptNo],
    ["Date received", formatDate(payment.paidAt, df)],
    ["Received from", payment.tenant.fullName],
    ["Phone", payment.tenant.phone],
    ["Property", payment.lease.unit.property.name],
    ["Unit", payment.lease.unit.unitNumber],
    ["Payment method", labelOf(PAYMENT_METHODS, payment.method)],
    ["Reference", payment.reference ?? "-"],
  ]);
  doc.moveDown(0.5);
  table(
    doc,
    [
      { label: "Description", width: 0.7 },
      { label: "Amount", width: 0.3, align: "right" },
    ],
    [[`Rent payment${payment.notes ? ` - ${payment.notes}` : ""}`, formatMoneyPlain(payment.amount, cur)]],
    { totalRow: ["Total received", formatMoneyPlain(payment.amount, cur)], fontSize: 11 },
  );
  keyValues(doc, [
    [after.balance > 0 ? "Balance still owed" : after.balance < 0 ? "Credit (paid in advance)" : "Balance", formatMoneyPlain(Math.abs(after.balance), cur)],
    ["Recorded by", payment.recordedBy?.name ?? "-"],
  ]);
  doc.moveDown(2);
  para(doc, "Thank you for your payment.", { size: 11 });
  footer(doc, `Generated ${formatDateTime(new Date(), org.timezone)} by PropertyDesk · ${org.name}`);
  return { buf: await toBuffer(doc), receiptNo: payment.receiptNo };
}
