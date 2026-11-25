import { prisma, type ScopedDb } from "../db";
import { summarizeBalance, classifyPayment } from "../domain/rent";

export async function nextReceiptNo(orgId: string): Promise<string> {
  const org = await prisma.organization.update({ where: { id: orgId }, data: { nextReceiptNo: { increment: 1 } }, select: { nextReceiptNo: true, receiptPrefix: true } });
  return `${org.receiptPrefix}-${String(org.nextReceiptNo - 1).padStart(5, "0")}`;
}

export async function recordPayment(
  db: ScopedDb,
  orgId: string,
  input: { leaseId: string; amount: number; paidAt: Date; method: string; reference?: string | null; notes?: string | null; recordedById?: string | null; receiptNo?: string },
  today: Date,
) {
  const lease = await db.lease.findUnique({ where: { id: input.leaseId }, include: { charges: true, payments: true } });
  if (!lease) throw new Error("Lease not found");
  const before = summarizeBalance(lease.charges, lease.payments, today);
  const payment = await db.payment.create({
    data: {
      organizationId: orgId,
      leaseId: lease.id,
      tenantId: lease.tenantId,
      amount: input.amount,
      paidAt: input.paidAt,
      method: input.method,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      recordedById: input.recordedById ?? null,
      receiptNo: input.receiptNo ?? (await nextReceiptNo(orgId)),
    },
  });
  return { payment, kind: classifyPayment(input.amount, before.balance), balanceBefore: before.balance, balanceAfter: before.balance - input.amount };
}
