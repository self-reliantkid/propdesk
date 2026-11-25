import { prisma } from "./db";

type AuditInput = {
  orgId: string;
  user?: { id: string; name: string } | null;
  action: "CREATE" | "UPDATE" | "DELETE" | "EXPORT" | "IMPORT" | "BACKUP" | "RESTORE" | "SETTINGS" | "LOGIN" | "LOGOUT";
  entityType: string;
  entityId?: string | null;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip?: string | null;
};

const IGNORE = new Set(["updatedAt", "createdAt", "passwordHash", "totpSecret", "sessionVersion"]);

/** Field-level diff of two records (only changed, non-sensitive fields). */
export function diff(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined) {
  const out: Record<string, [unknown, unknown]> = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    if (IGNORE.has(k)) continue;
    const a = norm(before?.[k]);
    const b = norm(after?.[k]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = [a, b];
  }
  return out;
}

function norm(v: unknown) {
  if (v instanceof Date) return v.toISOString();
  if (v === undefined) return null;
  return v;
}

export async function audit(input: AuditInput) {
  const changes = input.before || input.after ? diff(input.before, input.after) : null;
  if (input.action === "UPDATE" && changes && Object.keys(changes).length === 0) return;
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: input.orgId,
        userId: input.user?.id ?? null,
        userName: input.user?.name ?? "System",
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        changes: changes ? JSON.stringify(changes) : null,
        ip: input.ip ?? null,
      },
    });
  } catch (e) {
    // Never let audit failure break the user's action, but make it visible in logs.
    console.error("[audit] failed to write audit log", e);
  }
}
