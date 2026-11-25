// Role-based permissions. This file is the single source of truth: server actions, API routes
// and pages call requirePermission() (lib/session.ts), and the UI uses can() only to hide buttons.
import type { Role } from "./constants";

export const PERMISSIONS = [
  "property.view",
  "property.edit",
  "property.delete",
  "tenant.view",
  "tenant.edit",
  "lease.view",
  "lease.edit",
  "rent.view",
  "rent.record",
  "rent.void",
  "maintenance.view",
  "maintenance.create",
  "maintenance.update",
  "maintenance.costs",
  "maintenance.delete",
  "contractor.view",
  "contractor.edit",
  "inspection.view",
  "inspection.perform",
  "inspection.manage",
  "schedule.manage",
  "expense.view",
  "expense.edit",
  "reports.operational",
  "reports.financial",
  "data.import",
  "data.export",
  "backup.manage",
  "user.manage",
  "settings.manage",
  "audit.view",
  "notification.view",
  "portal.use",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const OWNER: Permission[] = PERMISSIONS.filter((p) => p !== "portal.use");

const MANAGER: Permission[] = OWNER.filter(
  (p) =>
    ![
      "reports.financial",
      "user.manage",
      "settings.manage",
      "audit.view",
      "backup.manage",
      "data.import",
      "data.export",
      "property.delete",
    ].includes(p),
);

const CARETAKER: Permission[] = [
  "property.view",
  "maintenance.view",
  "maintenance.create",
  "maintenance.update",
  "contractor.view",
  "inspection.view",
  "inspection.perform",
  "notification.view",
];

const TENANT: Permission[] = ["portal.use"];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(OWNER),
  MANAGER: new Set(MANAGER),
  CARETAKER: new Set(CARETAKER),
  TENANT: new Set(TENANT),
};

export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role as Role]?.has(permission) ?? false;
}

/** Caretakers only see the properties they are assigned to; other staff see all. */
export function isPropertyRestricted(role: string): boolean {
  return role === "CARETAKER";
}

export class PermissionError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
    this.name = "PermissionError";
  }
}
