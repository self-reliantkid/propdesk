// Default repair categories and inspection checklists for a new client organisation.
// The construction engineers can edit all of these in Settings.
import type { Prisma, PrismaClient } from "@prisma/client";

type Tx = PrismaClient | Prisma.TransactionClient;

export const DEFAULT_CATEGORIES: { name: string; description: string; defectTypes: string[] }[] = [
  { name: "Roofing", description: "Roof covering, gutters, fascia, ceilings below roof", defectTypes: ["Leak", "Missing/loose sheets", "Rusted sheets", "Blocked gutter", "Damaged fascia", "Sagging ceiling"] },
  { name: "Plumbing", description: "Water supply, pipes, taps, toilets, tanks, pumps", defectTypes: ["Leaking pipe", "Burst pipe", "Dripping tap", "Blocked toilet", "Low pressure", "Faulty pump", "Tank leak"] },
  { name: "Electrical", description: "Wiring, sockets, lighting, meters, distribution boards", defectTypes: ["No power", "Faulty socket", "Faulty switch", "Tripping breaker", "Exposed wiring", "Light fitting", "Meter fault"] },
  { name: "Structural", description: "Foundations, walls, columns, beams, slabs", defectTypes: ["Wall crack (hairline)", "Wall crack (structural)", "Settlement", "Spalling concrete", "Exposed reinforcement", "Damp/rising damp"] },
  { name: "Painting & finishes", description: "Internal and external paint, plaster, tiles", defectTypes: ["Peeling paint", "Stains/mould", "Cracked plaster", "Loose/broken tiles"] },
  { name: "Windows & doors", description: "Frames, glazing, locks, hinges, burglar proofing", defectTypes: ["Broken glass", "Faulty lock", "Sticking door", "Damaged frame", "Broken louvre", "Burglar bar damage"] },
  { name: "Drainage", description: "Surface drains, septic tank, soakaway, sewer", defectTypes: ["Blocked drain", "Septic tank full", "Odour", "Standing water", "Damaged cover slab"] },
  { name: "Carpentry", description: "Cupboards, wardrobes, kitchen units, ceilings", defectTypes: ["Broken cupboard", "Termite damage", "Damaged ceiling board"] },
  { name: "Fire & safety", description: "Extinguishers, alarms, exits, security", defectTypes: ["Expired extinguisher", "Faulty alarm", "Blocked exit", "Security light out"] },
  { name: "External works", description: "Fence wall, gate, paving, compound, landscaping", defectTypes: ["Damaged fence wall", "Faulty gate", "Broken paving", "Overgrown compound"] },
  { name: "Appliances", description: "Water heaters, AC units, fans, cookers supplied with unit", defectTypes: ["AC not cooling", "Water heater fault", "Ceiling fan fault"] },
  { name: "Pest control", description: "Termites, rodents, insects", defectTypes: ["Termites", "Rodents", "Cockroaches", "Bees/wasps"] },
];

export const DEFAULT_TEMPLATES: { name: string; description: string; items: { section: string; label: string; category: string; guidance?: string }[] }[] = [
  {
    name: "Full property condition survey",
    description: "Complete building condition inspection by the engineering team.",
    items: [
      { section: "Roof", label: "Roof covering (sheets/tiles)", category: "Roofing", guidance: "Look for rust, missing or loose sheets, signs of leaks" },
      { section: "Roof", label: "Gutters and downpipes", category: "Roofing" },
      { section: "Roof", label: "Fascia and barge boards", category: "Roofing" },
      { section: "Roof", label: "Ceilings (stains, sagging)", category: "Roofing" },
      { section: "Structure", label: "External walls (cracks)", category: "Structural", guidance: "Note crack width and direction; diagonal cracks over 3mm are structural" },
      { section: "Structure", label: "Columns and beams", category: "Structural" },
      { section: "Structure", label: "Floor slabs", category: "Structural" },
      { section: "Structure", label: "Foundations / settlement signs", category: "Structural" },
      { section: "Structure", label: "Damp and mould", category: "Structural" },
      { section: "Plumbing", label: "Water supply and pressure", category: "Plumbing" },
      { section: "Plumbing", label: "Taps, sinks and showers", category: "Plumbing" },
      { section: "Plumbing", label: "Toilets and cisterns", category: "Plumbing" },
      { section: "Plumbing", label: "Water tank and pump", category: "Plumbing" },
      { section: "Electrical", label: "Distribution board and breakers", category: "Electrical" },
      { section: "Electrical", label: "Sockets and switches", category: "Electrical" },
      { section: "Electrical", label: "Lighting", category: "Electrical" },
      { section: "Electrical", label: "Earthing", category: "Electrical" },
      { section: "Openings", label: "Doors, locks and hinges", category: "Windows & doors" },
      { section: "Openings", label: "Windows, glazing and burglar proofing", category: "Windows & doors" },
      { section: "Finishes", label: "Internal paint and plaster", category: "Painting & finishes" },
      { section: "Finishes", label: "External paint", category: "Painting & finishes" },
      { section: "Finishes", label: "Floor and wall tiles", category: "Painting & finishes" },
      { section: "Drainage", label: "Surface drains", category: "Drainage" },
      { section: "Drainage", label: "Septic tank / soakaway", category: "Drainage" },
      { section: "External", label: "Fence wall and gate", category: "External works" },
      { section: "External", label: "Compound and paving", category: "External works" },
      { section: "Safety", label: "Fire extinguishers and exits", category: "Fire & safety" },
    ],
  },
  {
    name: "Move-in / move-out unit check",
    description: "Room-by-room check when a tenant moves in or out.",
    items: [
      { section: "Living room", label: "Walls, ceiling and paint", category: "Painting & finishes" },
      { section: "Living room", label: "Floor", category: "Painting & finishes" },
      { section: "Living room", label: "Windows and doors", category: "Windows & doors" },
      { section: "Living room", label: "Lights, fans and sockets", category: "Electrical" },
      { section: "Kitchen", label: "Sink and taps", category: "Plumbing" },
      { section: "Kitchen", label: "Cabinets and worktops", category: "Carpentry" },
      { section: "Kitchen", label: "Sockets and lights", category: "Electrical" },
      { section: "Bathroom", label: "Toilet", category: "Plumbing" },
      { section: "Bathroom", label: "Shower / bath and taps", category: "Plumbing" },
      { section: "Bathroom", label: "Tiles", category: "Painting & finishes" },
      { section: "Bedrooms", label: "Walls, ceiling and paint", category: "Painting & finishes" },
      { section: "Bedrooms", label: "Wardrobes", category: "Carpentry" },
      { section: "Bedrooms", label: "Windows and doors", category: "Windows & doors" },
      { section: "General", label: "Keys handed over / returned", category: "Windows & doors" },
      { section: "General", label: "Meter readings recorded", category: "Electrical" },
    ],
  },
  {
    name: "Roof check (preventive)",
    description: "Before and after the rainy season.",
    items: [
      { section: "Roof", label: "Roof sheets / tiles", category: "Roofing" },
      { section: "Roof", label: "Fixings and ridge caps", category: "Roofing" },
      { section: "Roof", label: "Gutters cleared", category: "Roofing" },
      { section: "Roof", label: "Ceiling stains inside", category: "Roofing" },
    ],
  },
  {
    name: "Electrical safety check (preventive)",
    description: "Yearly electrical check.",
    items: [
      { section: "Electrical", label: "Distribution board", category: "Electrical" },
      { section: "Electrical", label: "Breakers / RCD test", category: "Electrical" },
      { section: "Electrical", label: "Visible wiring condition", category: "Electrical" },
      { section: "Electrical", label: "Earthing", category: "Electrical" },
    ],
  },
];

export async function seedOrgDefaults(tx: Tx, organizationId: string) {
  const cats = new Map<string, string>();
  let i = 0;
  for (const c of DEFAULT_CATEGORIES) {
    const row = await tx.defectCategory.upsert({
      where: { organizationId_name: { organizationId, name: c.name } },
      update: {},
      create: { organizationId, name: c.name, description: c.description, defectTypes: c.defectTypes.join("\n"), sortOrder: i++ },
    });
    cats.set(c.name, row.id);
  }
  const existing = await tx.inspectionTemplate.count({ where: { organizationId } });
  if (existing === 0) {
    for (const t of DEFAULT_TEMPLATES) {
      await tx.inspectionTemplate.create({
        data: {
          organizationId,
          name: t.name,
          description: t.description,
          items: {
            create: t.items.map((it, idx) => ({
              organizationId,
              section: it.section,
              label: it.label,
              guidance: it.guidance,
              categoryId: cats.get(it.category) ?? null,
              sortOrder: idx,
            })),
          },
        },
      });
    }
  }
  return cats;
}
