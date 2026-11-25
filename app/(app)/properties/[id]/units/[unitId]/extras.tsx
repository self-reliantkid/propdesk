import Link from "next/link";
import { Plus } from "lucide-react";
import type { Ctx } from "@/lib/session";
import { LeaseHistory } from "@/components/lease-history";
import { JobList } from "@/components/job-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export async function UnitExtras({ ctx, unitId, propertyId }: { ctx: Ctx; unitId: string; propertyId: string }) {
  return (
    <>
      <LeaseHistory ctx={ctx} where={{ unitId }} newLeaseHref={`/leases/new?unitId=${unitId}`} />
      {ctx.can("maintenance.view") && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Repairs in this unit</CardTitle>
            {ctx.can("maintenance.create") && (
              <Button asChild size="sm">
                <Link href={`/maintenance/new?propertyId=${propertyId}&unitId=${unitId}`}>
                  <Plus /> Log a repair
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <JobList ctx={ctx} where={{ unitId }} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
