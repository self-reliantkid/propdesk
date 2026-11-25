"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { handle, parseForm, UserError, type ActionState } from "@/lib/actions";
import { requirePermission, assertPropertyAccess } from "@/lib/session";
import { audit } from "@/lib/audit";
import { int, money, oneOf, optDate, optFloat, optInt, optMoney, optText, text } from "@/lib/validation";
import { PROPERTY_TYPES, UNIT_STATUS, UTILITIES } from "@/lib/constants";

const propertySchema = z.object({
  name: text("Property name", 120),
  address: text("Address", 300),
  city: optText(100),
  region: optText(100),
  gpsAddress: optText(40),
  type: oneOf(PROPERTY_TYPES.values, "Property type"),
  plannedUnits: int("Number of units", 1, 2000),
  size: optFloat("Size"),
  sizeUnit: z.enum(["sqm", "sqft", "acres", "plots", "hectares"]).default("sqm"),
  yearBuilt: optInt("Year built", 1800, 2100),
  purchaseDate: optDate("Purchase date"),
  purchasePrice: optMoney("Purchase price"),
  insuranceProvider: optText(120),
  insurancePolicyNo: optText(80),
  insuranceRenewalDate: optDate("Insurance renewal date"),
  notes: optText(5000),
});

export async function createProperty(_: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("property.edit");
    const data = parseForm(propertySchema, fd);
    const p = await ctx.db.property.create({ data: { ...data, organizationId: ctx.orgId } });
    // Optionally create numbered units straight away
    if (fd.get("createUnits") === "on" && data.plannedUnits > 0 && data.type !== "LAND") {
      const rent = money("Default rent").safeParse(fd.get("defaultRent") || "0");
      await ctx.db.unit.createMany({
        data: Array.from({ length: Math.min(data.plannedUnits, 500) }, (_, i) => ({
          organizationId: ctx.orgId,
          propertyId: p.id,
          unitNumber: data.plannedUnits === 1 ? "Main" : String(i + 1),
          rentAmount: rent.success ? rent.data : 0,
        })),
      });
    }
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Property", entityId: p.id, summary: `Added property "${p.name}"` });
    revalidatePath("/properties");
    return { ok: true, message: "Property added.", redirectTo: `/properties/${p.id}` };
  });
}

export async function updateProperty(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("property.edit");
    const data = parseForm(propertySchema, fd);
    const before = await ctx.db.property.findUnique({ where: { id } });
    if (!before) throw new UserError("Property not found.");
    const after = await ctx.db.property.update({ where: { id }, data });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Property", entityId: id, summary: `Updated property "${after.name}"`, before, after });
    revalidatePath(`/properties/${id}`);
    return { ok: true, message: "Property saved.", redirectTo: `/properties/${id}` };
  });
}

export async function setPropertyArchived(id: string, archived: boolean): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("property.edit");
    const p = await ctx.db.property.update({ where: { id }, data: { archived } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Property", entityId: id, summary: `${archived ? "Archived" : "Restored"} property "${p.name}"` });
    revalidatePath("/properties");
    revalidatePath(`/properties/${id}`);
    return { ok: true, message: archived ? "Property archived. It is hidden from lists but its history is kept." : "Property restored." };
  });
}

export async function deleteProperty(id: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("property.delete");
    const leases = await ctx.db.lease.count({ where: { unit: { propertyId: id } } });
    if (leases > 0) throw new UserError("This property has lease records, so it can't be deleted. Archive it instead to keep the history.");
    const p = await ctx.db.property.findUnique({ where: { id } });
    if (!p) throw new UserError("Property not found.");
    await ctx.db.property.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Property", entityId: id, summary: `Deleted property "${p.name}"`, before: p });
    revalidatePath("/properties");
    return { ok: true, message: "Property deleted.", redirectTo: "/properties" };
  });
}

// ---- Units ----
const unitSchema = z.object({
  unitNumber: text("Unit number/name", 40),
  description: optText(200),
  size: optFloat("Size"),
  bedrooms: optInt("Bedrooms", 0, 50),
  bathrooms: optInt("Bathrooms", 0, 50),
  rentAmount: money("Rent amount"),
  status: oneOf(UNIT_STATUS.values, "Status"),
  notes: optText(2000),
});

export async function saveUnit(propertyId: string, unitId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("property.edit");
    const property = await ctx.db.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new UserError("Property not found.");
    const data = parseForm(unitSchema, fd);
    const clash = await ctx.db.unit.findFirst({ where: { propertyId, unitNumber: data.unitNumber, ...(unitId ? { id: { not: unitId } } : {}) } });
    if (clash) throw new UserError(`There is already a unit called "${data.unitNumber}" in this property.`, "unitNumber");
    if (unitId) {
      const before = await ctx.db.unit.findUnique({ where: { id: unitId } });
      if (!before || before.propertyId !== propertyId) throw new UserError("Unit not found.");
      const after = await ctx.db.unit.update({ where: { id: unitId }, data });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "UPDATE", entityType: "Unit", entityId: unitId, summary: `Updated unit ${after.unitNumber} at ${property.name}`, before, after });
    } else {
      const u = await ctx.db.unit.create({ data: { ...data, propertyId, organizationId: ctx.orgId } });
      await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "Unit", entityId: u.id, summary: `Added unit ${u.unitNumber} to ${property.name}` });
    }
    revalidatePath(`/properties/${propertyId}`);
    return { ok: true, message: unitId ? "Unit saved." : "Unit added." };
  });
}

export async function deleteUnit(unitId: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("property.edit");
    const unit = await ctx.db.unit.findUnique({ where: { id: unitId }, include: { _count: { select: { leases: true } } } });
    if (!unit) throw new UserError("Unit not found.");
    if (unit._count.leases > 0) throw new UserError("This unit has lease history, so it can't be deleted.");
    await ctx.db.unit.delete({ where: { id: unitId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "Unit", entityId: unitId, summary: `Deleted unit ${unit.unitNumber}`, before: unit });
    revalidatePath(`/properties/${unit.propertyId}`);
    return { ok: true, message: "Unit deleted.", redirectTo: `/properties/${unit.propertyId}` };
  });
}

// ---- Utility accounts ----
const utilitySchema = z.object({
  utility: oneOf(UTILITIES.values, "Utility"),
  provider: optText(100),
  accountNumber: text("Account number", 60),
  meterNumber: optText(60),
  unitId: z.preprocess((v) => (v ? String(v) : null), z.string().nullable()),
  notes: optText(500),
});

export async function addUtilityAccount(propertyId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return handle(fd, async () => {
    const ctx = await requirePermission("property.edit");
    assertPropertyAccess(ctx, propertyId);
    const data = parseForm(utilitySchema, fd);
    if (data.unitId && !(await ctx.db.unit.findFirst({ where: { id: data.unitId, propertyId } }))) throw new UserError("Unit not found.", "unitId");
    const u = await ctx.db.utilityAccount.create({ data: { ...data, propertyId, organizationId: ctx.orgId } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "CREATE", entityType: "UtilityAccount", entityId: u.id, summary: `Added ${u.utility.toLowerCase()} account ${u.accountNumber}` });
    revalidatePath(`/properties/${propertyId}`);
    return { ok: true, message: "Utility account added." };
  });
}

export async function deleteUtilityAccount(id: string): Promise<ActionState> {
  return handle(null, async () => {
    const ctx = await requirePermission("property.edit");
    const u = await ctx.db.utilityAccount.findUnique({ where: { id } });
    if (!u) throw new UserError("Not found.");
    await ctx.db.utilityAccount.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, user: ctx.user, action: "DELETE", entityType: "UtilityAccount", entityId: id, summary: `Removed ${u.utility.toLowerCase()} account ${u.accountNumber}`, before: u });
    revalidatePath(`/properties/${u.propertyId}`);
    return { ok: true, message: "Utility account removed." };
  });
}
