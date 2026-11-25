// Property page sections contributed by other modules.
import type { Ctx } from "@/lib/session";
import { TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { LeaseHistory } from "@/components/lease-history";

export async function PropertyStats(_: { ctx: Ctx; propertyId: string }) {
  return null;
}

export function PropertyExtraTriggers({ ctx }: { ctx: Ctx }) {
  return <>{ctx.can("lease.view") && <TabsTrigger value="tenants">Tenants</TabsTrigger>}</>;
}

export async function PropertyExtraTabs({ ctx, propertyId }: { ctx: Ctx; propertyId: string }) {
  return (
    <>
      {ctx.can("lease.view") && (
        <TabsContent value="tenants">
          <LeaseHistory ctx={ctx} where={{ unit: { propertyId } }} showUnit />
        </TabsContent>
      )}
    </>
  );
}
