import { ActionForm, CheckboxField, Field, FormGrid, FormSection, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { requirePagePermission } from "@/lib/session";
import { CURRENCIES, DATE_FORMATS } from "@/lib/constants";
import { updateOrganization } from "./actions";

const TIMEZONES = ["Africa/Accra", "Africa/Lagos", "Africa/Abidjan", "Africa/Nairobi", "Africa/Johannesburg", "Europe/London", "UTC", "America/New_York"];

export default async function OrganizationSettings() {
  const ctx = await requirePagePermission("settings.manage");
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  return (
    <ActionForm action={updateOrganization} successMessage="Settings saved." className="max-w-3xl">
      <FormSection title="Organisation details" description="Shown on receipts and reports.">
        <Field name="name" label="Organisation / owner name" defaultValue={org.name} required />
        <FormGrid>
          <Field name="phone" label="Phone" defaultValue={org.phone} type="tel" />
          <Field name="email" label="Email" defaultValue={org.email} type="email" />
        </FormGrid>
        <Field name="address" label="Address" defaultValue={org.address} multiline rows={2} />
      </FormSection>
      <FormSection title="Money, dates and time">
        <FormGrid cols={3}>
          <Field name="currency" label="Currency" defaultValue={org.currency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          <Field name="dateFormat" label="Date format" defaultValue={org.dateFormat} options={DATE_FORMATS.map((c) => ({ value: c, label: c }))} />
          <Field name="timezone" label="Timezone" defaultValue={org.timezone} options={Array.from(new Set([org.timezone, ...TIMEZONES])).map((c) => ({ value: c, label: c }))} />
        </FormGrid>
        <FormGrid>
          <Field name="receiptPrefix" label="Receipt number prefix" defaultValue={org.receiptPrefix} hint={`Next receipt: ${org.receiptPrefix}-${String(org.nextReceiptNo).padStart(5, "0")}`} />
        </FormGrid>
      </FormSection>
      <FormSection title="Reminder timing" description="How many days in advance reminders are sent.">
        <FormGrid>
          <Field name="rentReminderDays" label="Rent due: remind this many days before" type="number" defaultValue={org.rentReminderDays} />
          <Field name="overdueReminderEvery" label="Overdue rent: remind every … days" type="number" defaultValue={org.overdueReminderEvery} />
          <Field name="leaseExpiryDays" label="Lease ending: remind this many days before" type="number" defaultValue={org.leaseExpiryDays} />
          <Field name="insuranceReminderDays" label="Insurance renewal: remind this many days before" type="number" defaultValue={org.insuranceReminderDays} />
          <Field name="inspectionReminderDays" label="Inspections & scheduled repairs: remind this many days before" type="number" defaultValue={org.inspectionReminderDays} />
        </FormGrid>
        <CheckboxField name="emailStaffReminders" label="Email reminders to staff as well as showing them in the app" defaultChecked={org.emailStaffReminders} hint="Each person can also turn emails off for themselves under My account." />
        <CheckboxField
          name="remindTenants"
          label="Send reminders to tenants (rent due, overdue rent, lease ending)"
          defaultChecked={org.remindTenants}
          hint="Uses the tenant's email address and phone number (SMS needs an SMS provider). Payment receipts are always offered when recording a payment."
        />
      </FormSection>
      <SubmitButton>Save settings</SubmitButton>
    </ActionForm>
  );
}
