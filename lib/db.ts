import { PrismaClient, Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Prisma client singleton
// ---------------------------------------------------------------------------
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ log: process.env.PRISMA_LOG === "1" ? ["query", "error", "warn"] : ["error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

// ---------------------------------------------------------------------------
// Multi-client isolation.
// Every model listed here has an organizationId column. scopedDb(orgId) returns a client
// that automatically adds `organizationId = orgId` to every read/update/delete filter and
// forces it on every create, so application code cannot accidentally read or change another
// client's data. The unscoped `prisma` client is used only for auth and deployment-level jobs.
// ---------------------------------------------------------------------------
export const SCOPED_MODELS = new Set<string>([
  "User",
  "PropertyAssignment",
  "Property",
  "UtilityAccount",
  "Unit",
  "Tenant",
  "Lease",
  "Charge",
  "Payment",
  "Document",
  "DefectCategory",
  "Contractor",
  "MaintenanceJob",
  "MaintenanceUpdate",
  "InspectionTemplate",
  "InspectionTemplateItem",
  "Inspection",
  "InspectionItem",
  "PreventiveSchedule",
  "Expense",
  "Notification",
  "AuditLog",
]);

const WHERE_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
  "upsert",
]);

type AnyArgs = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown; create?: unknown };

export function scopedDb(organizationId: string) {
  if (!organizationId) throw new Error("scopedDb requires an organizationId");
  return prisma.$extends({
    name: "organizationScope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !SCOPED_MODELS.has(model)) return query(args);
          const a = (args ?? {}) as AnyArgs;
          if (WHERE_OPS.has(operation)) {
            a.where = { ...(a.where ?? {}), organizationId };
          }
          if (operation === "create" || operation === "upsert") {
            const key = operation === "create" ? "data" : "create";
            const d = (a[key] ?? {}) as Record<string, unknown>;
            if ("organization" in d) delete d.organization;
            a[key] = { ...d, organizationId };
          }
          if (operation === "createMany" || operation === "createManyAndReturn") {
            const rows = Array.isArray(a.data) ? a.data : [a.data];
            a.data = rows.map((r) => ({ ...(r as object), organizationId }));
          }
          if ((operation === "update" || operation === "updateMany" || operation === "upsert") && a.data) {
            const d = a.data as Record<string, unknown>;
            if ("organizationId" in d && d.organizationId !== organizationId) delete d.organizationId;
          }
          return query(a as typeof args);
        },
      },
    },
  });
}

export type ScopedDb = ReturnType<typeof scopedDb>;
export { Prisma };
