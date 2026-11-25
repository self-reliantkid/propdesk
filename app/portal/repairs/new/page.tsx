import Link from "next/link";
import { requireTenant } from "@/lib/session";
import { tenantUnits } from "@/lib/portal";
import { ActionForm, CheckboxField, Field, SubmitButton } from "@/components/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { reportRepair } from "../../actions";

export const metadata = { title: "Report a problem" };

export default async function NewRepair() {
  const ctx = await requireTenant();
  const units = await tenantUnits(ctx.db, ctx.user.tenantId);
  return (
    <div className="space-y-4">
      <Link href="/portal" className="text-muted-foreground text-sm hover:underline">
        ← Back
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Report a problem</CardTitle>
          <CardDescription>Tell us what is wrong. Photos help us send the right person. For fire, gas or flooding emergencies, also phone us straight away.</CardDescription>
        </CardHeader>
        <CardContent>
          {units.length === 0 ? (
            <p className="text-muted-foreground text-sm">You can report repairs while you have an active lease.</p>
          ) : (
            <ActionForm action={reportRepair} encType="multipart/form-data">
              <Field
                name="unitId"
                label="Where"
                required
                options={units.map((u) => ({ value: u.id, label: `${u.property.name}, unit ${u.unitNumber}` }))}
                defaultValue={units.length === 1 ? units[0].id : undefined}
              />
              <Field name="title" label="What is the problem?" required placeholder="e.g. Kitchen tap is leaking" />
              <Field name="location" label="Which room or area?" placeholder="e.g. Kitchen, under the sink" />
              <Field name="description" label="Details" multiline rows={4} required placeholder="When did it start? How bad is it?" />
              <Field name="photos" label="Photos (up to 5, optional)" type="file" accept="image/*" multiple />
              <CheckboxField name="urgent" label="This is urgent (water leak, no power, security problem)" />
              <SubmitButton pendingText="Sending…">Send request</SubmitButton>
            </ActionForm>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
