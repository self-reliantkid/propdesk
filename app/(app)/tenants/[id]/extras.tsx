import type { Ctx } from "@/lib/session";

export async function TenantExtras(_: { ctx: Ctx; tenantId: string }) {
  return null;
}
