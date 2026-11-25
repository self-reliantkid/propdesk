import type { Ctx } from "../session";
import { propertyIdScope } from "../session";

export async function jobFormData(ctx: Ctx) {
  const [properties, categories, contractors, staff] = await Promise.all([
    ctx.db.property.findMany({ where: { archived: false, ...propertyIdScope(ctx) }, include: { units: { orderBy: { unitNumber: "asc" }, select: { id: true, unitNumber: true } } }, orderBy: { name: "asc" } }),
    ctx.db.defectCategory.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    ctx.db.contractor.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    ctx.db.user.findMany({ where: { active: true, role: { in: ["OWNER", "MANAGER", "CARETAKER"] } }, orderBy: { name: "asc" } }),
  ]);
  return {
    properties: properties.map((p) => ({ value: p.id, label: p.name, units: p.units.map((u) => ({ value: u.id, label: u.unitNumber })) })),
    categories: categories.map((c) => ({ value: c.id, label: c.name, defectTypes: (c.defectTypes ?? "").split("\n").filter(Boolean) })),
    contractors: contractors.map((c) => ({ value: c.id, label: `${c.name}${c.trade ? ` (${c.trade})` : ""}` })),
    staff: staff.map((u) => ({ value: u.id, label: `${u.name} (${u.role.toLowerCase()})` })),
  };
}
