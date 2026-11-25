// Access rules for uploaded documents (photos, signed leases, quotations, receipts).
import type { Ctx } from "./session";
import type { EntityType } from "./constants";
import type { Permission } from "./permissions";
import { PermissionError } from "./permissions";

const RULES: Record<EntityType, { view: Permission; edit: Permission }> = {
  PROPERTY: { view: "property.view", edit: "property.edit" },
  UNIT: { view: "property.view", edit: "property.edit" },
  TENANT: { view: "tenant.view", edit: "tenant.edit" },
  LEASE: { view: "lease.view", edit: "lease.edit" },
  MAINTENANCE: { view: "maintenance.view", edit: "maintenance.update" },
  INSPECTION: { view: "inspection.view", edit: "inspection.perform" },
  INSPECTION_ITEM: { view: "inspection.view", edit: "inspection.perform" },
  EXPENSE: { view: "expense.view", edit: "expense.edit" },
  CONTRACTOR: { view: "contractor.view", edit: "contractor.edit" },
};

/** Financial documents attached to repairs are hidden from caretakers. */
const FINANCIAL_KINDS = new Set(["QUOTATION", "INVOICE", "RECEIPT"]);

/** Finds the property an entity belongs to (for caretaker checks). Returns undefined if entity not found. */
export async function resolveEntityProperty(ctx: Ctx, entityType: EntityType, entityId: string): Promise<string | null | undefined> {
  const db = ctx.db;
  switch (entityType) {
    case "PROPERTY":
      return (await db.property.findUnique({ where: { id: entityId }, select: { id: true } }))?.id;
    case "UNIT":
      return (await db.unit.findUnique({ where: { id: entityId }, select: { propertyId: true } }))?.propertyId;
    case "TENANT":
      return (await db.tenant.findUnique({ where: { id: entityId }, select: { id: true } })) ? null : undefined;
    case "LEASE":
      return (await db.lease.findUnique({ where: { id: entityId }, select: { unit: { select: { propertyId: true } } } }))?.unit.propertyId;
    case "MAINTENANCE":
      return (await db.maintenanceJob.findUnique({ where: { id: entityId }, select: { propertyId: true } }))?.propertyId;
    case "INSPECTION":
      return (await db.inspection.findUnique({ where: { id: entityId }, select: { propertyId: true } }))?.propertyId;
    case "INSPECTION_ITEM":
      return (await db.inspectionItem.findUnique({ where: { id: entityId }, select: { inspection: { select: { propertyId: true } } } }))?.inspection.propertyId;
    case "EXPENSE":
      return (await db.expense.findUnique({ where: { id: entityId }, select: { propertyId: true } }))?.propertyId;
    case "CONTRACTOR":
      return (await db.contractor.findUnique({ where: { id: entityId }, select: { id: true } })) ? null : undefined;
  }
}

export function assertDocumentAccess(ctx: Ctx, entityType: EntityType, kind: string, mode: "view" | "edit", propertyId: string | null) {
  const rule = RULES[entityType];
  if (!rule) throw new PermissionError();
  if (!ctx.can(rule[mode])) throw new PermissionError();
  if (entityType === "MAINTENANCE" && FINANCIAL_KINDS.has(kind) && !ctx.can("maintenance.costs")) throw new PermissionError();
  if (propertyId && ctx.propertyIds && !ctx.propertyIds.includes(propertyId)) throw new PermissionError("You are not assigned to this property.");
}

export function canSeeDocumentKind(ctx: Ctx, entityType: EntityType, kind: string) {
  return !(entityType === "MAINTENANCE" && FINANCIAL_KINDS.has(kind) && !ctx.can("maintenance.costs"));
}
