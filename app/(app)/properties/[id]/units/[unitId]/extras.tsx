import type { Ctx } from "@/lib/session";
import { LeaseHistory } from "@/components/lease-history";

export async function UnitExtras({ ctx, unitId }: { ctx: Ctx; unitId: string; propertyId: string }) {
  return <LeaseHistory ctx={ctx} where={{ unitId }} newLeaseHref={`/leases/new?unitId=${unitId}`} />;
}
