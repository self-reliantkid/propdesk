// Property page sections contributed by other modules (filled in by later phases).
import type { Ctx } from "@/lib/session";

export async function PropertyStats(_: { ctx: Ctx; propertyId: string }) {
  return null;
}

export function PropertyExtraTriggers(_: { ctx: Ctx }) {
  return null;
}

export async function PropertyExtraTabs(_: { ctx: Ctx; propertyId: string }) {
  return null;
}
