import { KeyRound } from "lucide-react";
import type { Ctx } from "@/lib/session";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/dates";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm, Field, Hidden, SubmitButton } from "@/components/form";
import { managePortalAccount } from "@/app/portal/actions";

/** Owner-only card for the tenant's portal login. Hidden when the portal is switched off. */
export async function PortalAccess({ ctx, tenantId, email }: { ctx: Ctx; tenantId: string; email: string | null }) {
  if (!env.tenantPortalEnabled || !ctx.can("user.manage")) return null;
  const user = await prisma.user.findFirst({ where: { tenantId, organizationId: ctx.orgId }, select: { email: true, active: true, lastLoginAt: true } });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4" /> Tenant portal
        </CardTitle>
        <CardDescription>Lets the tenant see their balance and receipts and report repairs online.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {user ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              Signs in as <strong>{user.email}</strong>
              <Badge variant={user.active ? "success" : "secondary"}>{user.active ? "Active" : "Switched off"}</Badge>
              <span className="text-muted-foreground">Last sign-in: {user.lastLoginAt ? formatDateTime(user.lastLoginAt, ctx.org.timezone) : "never"}</span>
            </p>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <ActionForm action={managePortalAccount} resetOnSuccess className="flex flex-wrap items-end gap-2">
                <Hidden name="tenantId" value={tenantId} />
                <Hidden name="op" value="reset" />
                <div className="min-w-56 flex-1">
                  <Field name="password" label="New temporary password" type="text" autoComplete="off" />
                </div>
                <SubmitButton variant="outline">Reset password</SubmitButton>
              </ActionForm>
              <ActionForm action={managePortalAccount}>
                <Hidden name="tenantId" value={tenantId} />
                <Hidden name="op" value={user.active ? "disable" : "enable"} />
                <SubmitButton variant={user.active ? "destructive" : "default"}>{user.active ? "Switch off access" : "Switch on access"}</SubmitButton>
              </ActionForm>
            </div>
          </>
        ) : (
          <ActionForm action={managePortalAccount} resetOnSuccess className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Hidden name="tenantId" value={tenantId} />
            <Hidden name="op" value="create" />
            <Field name="email" label="Tenant's email (to sign in)" type="email" defaultValue={email ?? ""} required />
            <Field name="password" label="Temporary password" type="text" autoComplete="off" required hint="At least 10 characters with letters and numbers." />
            <SubmitButton>Create login</SubmitButton>
          </ActionForm>
        )}
      </CardContent>
    </Card>
  );
}
