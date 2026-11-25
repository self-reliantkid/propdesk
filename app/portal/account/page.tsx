import { requireTenant } from "@/lib/session";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { changePassword } from "@/app/(app)/account/actions";

export const metadata = { title: "Password" };

export default async function PortalAccount() {
  const ctx = await requireTenant();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>
          You sign in as {ctx.user.email}. Use at least 10 characters with letters and numbers.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ActionForm action={changePassword} resetOnSuccess successMessage="Password changed.">
          <Field name="current" label="Current password" type="password" autoComplete="current-password" required />
          <Field name="next" label="New password" type="password" autoComplete="new-password" required />
          <Field name="confirm" label="New password again" type="password" autoComplete="new-password" required />
          <SubmitButton>Change password</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
