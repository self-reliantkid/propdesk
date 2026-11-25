import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { env } from "./env";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma, scopedDb, type ScopedDb } from "./db";
import { can, isPropertyRestricted, PermissionError, type Permission } from "./permissions";
import type { Role } from "./constants";

export type Ctx = {
  user: { id: string; name: string; email: string; role: Role; tenantId: string | null; totpEnabled: boolean; mustChangePassword: boolean };
  org: {
    id: string;
    name: string;
    currency: string;
    dateFormat: string;
    timezone: string;
  };
  orgId: string;
  role: Role;
  db: ScopedDb;
  /** null = all properties, otherwise the ids the user may access */
  propertyIds: string[] | null;
  can: (p: Permission) => boolean;
};

/** Loads the signed-in user from the database and validates the session (active, version). */
export const getCtx = cache(async (): Promise<Ctx | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { organization: true, assignments: { select: { propertyId: true } } },
  });
  if (!user || !user.active || !user.organization.active) return null;
  if (user.sessionVersion !== session.user.sessionVersion) return null;
  // Tenant accounts stop working as soon as the portal is switched off.
  if (user.role === "TENANT" && (!env.tenantPortalEnabled || !user.tenantId)) return null;
  const role = user.role as Role;
  return {
    user: { id: user.id, name: user.name, email: user.email, role, tenantId: user.tenantId, totpEnabled: user.totpEnabled, mustChangePassword: user.mustChangePassword },
    org: {
      id: user.organization.id,
      name: user.organization.name,
      currency: user.organization.currency,
      dateFormat: user.organization.dateFormat,
      timezone: user.organization.timezone,
    },
    orgId: user.organizationId,
    role,
    db: scopedDb(user.organizationId),
    propertyIds: isPropertyRestricted(role) ? user.assignments.map((a) => a.propertyId) : null,
    can: (p: Permission) => can(role, p),
  };
});

/** For pages: redirects to /login when not signed in. Tenants are sent to the portal. */
export async function requireUser(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  return ctx;
}

export async function requireStaff(): Promise<Ctx> {
  const ctx = await requireUser();
  if (ctx.role === "TENANT") redirect("/portal");
  return ctx;
}

/** For tenant portal pages: only signed-in tenant accounts, and only when the portal is switched on. */
export async function requireTenant(): Promise<Ctx & { user: { tenantId: string } }> {
  if (!env.tenantPortalEnabled) notFound();
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (ctx.role !== "TENANT") redirect("/dashboard");
  return ctx as Ctx & { user: { tenantId: string } };
}

/** For pages: shows the "no access" page when the permission is missing. */
export async function requirePagePermission(p: Permission): Promise<Ctx> {
  const ctx = await requireStaff();
  if (!ctx.can(p)) redirect("/no-access");
  return ctx;
}

/** For server actions / API routes: throws PermissionError (never redirects). */
export async function requirePermission(p: Permission): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) throw new PermissionError("Your session has ended. Please sign in again.");
  if (!ctx.can(p)) throw new PermissionError();
  return ctx;
}

/** Throws unless the user may access this property (caretakers: assigned only). */
export function assertPropertyAccess(ctx: Ctx, propertyId: string | null | undefined) {
  if (!propertyId) return;
  if (ctx.propertyIds && !ctx.propertyIds.includes(propertyId)) {
    throw new PermissionError("You are not assigned to this property.");
  }
}

/** Prisma where-fragment limiting results to accessible properties. */
export function propertyScope(ctx: Ctx): { propertyId?: { in: string[] } } {
  return ctx.propertyIds ? { propertyId: { in: ctx.propertyIds } } : {};
}
export function propertyIdScope(ctx: Ctx): { id?: { in: string[] } } {
  return ctx.propertyIds ? { id: { in: ctx.propertyIds } } : {};
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}
