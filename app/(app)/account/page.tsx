import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ActionForm, CheckboxField, Field, FormGrid, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { otpauthUrl } from "@/lib/totp";
import { ROLES } from "@/lib/constants";
import { changePassword, confirmTotp, disableTotp, updateNotificationPrefs } from "./actions";
import { StartTotpButton } from "./start-totp";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const ctx = await requireStaff();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
  const pendingSetup = !user.totpEnabled && user.totpSecret;
  const qr = pendingSetup ? await QRCode.toDataURL(otpauthUrl(user.totpSecret!, user.email)) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="My account" description={`${user.name} · ${user.email} · ${ROLES.labels[ctx.role]}`} />
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>Use at least 10 characters with letters and numbers.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={changePassword} resetOnSuccess successMessage="Password changed.">
            <Field name="current" label="Current password" type="password" autoComplete="current-password" required />
            <FormGrid>
              <Field name="next" label="New password" type="password" autoComplete="new-password" required />
              <Field name="confirm" label="Type the new password again" type="password" autoComplete="new-password" required />
            </FormGrid>
            <SubmitButton>Change password</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
          <CardDescription>Reminders always appear under the bell icon. You can also get them by email ({user.email}).</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={updateNotificationPrefs} successMessage="Saved.">
            <CheckboxField name="emailNotifications" label="Email me reminders and urgent repair updates" defaultChecked={user.emailNotifications} />
            <SubmitButton variant="outline">Save</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="text-primary size-5" /> Two-step sign-in
          </CardTitle>
          <CardDescription>
            Adds a 6-digit code from an app such as Google Authenticator or Microsoft Authenticator when you sign in.
            {ctx.role === "OWNER" && " Strongly recommended for owners, because your account can see everything."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {user.totpEnabled ? (
            <>
              <p className="text-success font-medium">Two-step sign-in is ON.</p>
              <ActionForm action={disableTotp} successMessage="Two-step sign-in switched off.">
                <Field name="code" label="To switch it off, enter a current code" inputMode="numeric" autoComplete="one-time-code" />
                <SubmitButton variant="outline">Switch off</SubmitButton>
              </ActionForm>
            </>
          ) : pendingSetup ? (
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr!} alt="QR code for your authenticator app" className="size-44 rounded-lg border bg-white p-2" />
              <div className="space-y-3">
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                  <li>Open your authenticator app and choose &quot;Add account&quot; / &quot;Scan QR code&quot;.</li>
                  <li>Scan this code. If you can&apos;t scan, type this key: <code className="bg-muted rounded px-1 break-all">{user.totpSecret}</code></li>
                  <li>Type the 6-digit code the app shows.</li>
                </ol>
                <ActionForm action={confirmTotp} successMessage="Two-step sign-in is now on.">
                  <Field name="code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" required />
                  <SubmitButton>Switch on</SubmitButton>
                </ActionForm>
              </div>
            </div>
          ) : (
            <StartTotpButton />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
