import { KeyRound, Pencil, UserPlus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckboxField, Field, FormGrid, SubmitButton } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";
import { EmptyState } from "@/components/empty-state";
import { prisma } from "@/lib/db";
import { requirePagePermission } from "@/lib/session";
import { ROLES, STAFF_ROLES } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { createUser, resetUserPassword, updateUser } from "./actions";

const roleOptions = STAFF_ROLES.map((r) => ({ value: r, label: ROLES.labels[r] }));

function PropertyChecklist({ properties, selected }: { properties: { id: string; name: string }[]; selected: string[] }) {
  if (!properties.length) return null;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Assigned properties</legend>
      <p className="text-muted-foreground text-xs">Caretakers only see the properties ticked here. Owners and managers always see everything.</p>
      <div className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
        {properties.map((p) => (
          <label key={p.id} className="hover:bg-muted flex items-center gap-2 rounded px-2 py-1.5 text-sm">
            <input type="checkbox" name="propertyIds" value={p.id} defaultChecked={selected.includes(p.id)} className="accent-primary size-4" />
            {p.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default async function UsersPage() {
  const ctx = await requirePagePermission("user.manage");
  const [users, properties] = await Promise.all([
    prisma.user.findMany({
      where: { organizationId: ctx.orgId, role: { not: "TENANT" } },
      include: { assignments: { include: { property: { select: { name: true } } } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    prisma.property.findMany({ where: { organizationId: ctx.orgId, archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">Owners see everything. Managers run day-to-day work but cannot see profit reports or manage accounts. Caretakers log and update repairs on their assigned properties only.</p>
        <FormDialog trigger={<><UserPlus /> Add staff member</>} title="Add a staff member" action={createUser} size="lg" wide>
          <FormGrid>
            <Field name="name" label="Full name" required />
            <Field name="email" label="Email (used to sign in)" type="email" required />
            <Field name="phone" label="Phone" type="tel" />
            <Field name="role" label="Role" options={roleOptions} defaultValue="CARETAKER" />
          </FormGrid>
          <Field name="password" label="Temporary password" type="text" hint="At least 10 characters with letters and numbers. Ask them to change it after first sign-in." required />
          <PropertyChecklist properties={properties} selected={[]} />
          <SubmitButton>Create account</SubmitButton>
        </FormDialog>
      </div>
      {users.length === 0 ? (
        <EmptyState icon={Users} title="No staff accounts yet" />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="hidden md:table-cell">Properties</TableHead>
                <TableHead className="hidden md:table-cell">Last sign-in</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id} className={u.active ? "" : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">{u.name}</div>
                    <div className="text-muted-foreground text-xs">{u.email}</div>
                    {!u.active && <Badge variant="secondary">Switched off</Badge>}
                    {u.totpEnabled && <Badge variant="success" className="ml-1">2-step on</Badge>}
                  </TableCell>
                  <TableCell>{ROLES.labels[u.role as keyof typeof ROLES.labels]}</TableCell>
                  <TableCell className="hidden max-w-xs md:table-cell">
                    {u.role === "CARETAKER" ? (u.assignments.map((a) => a.property.name).join(", ") || <span className="text-destructive">None assigned</span>) : "All"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt, ctx.org.timezone) : "Never"}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <FormDialog trigger={<><Pencil /> Edit</>} variant="outline" size="sm" title={`Edit ${u.name}`} action={updateUser.bind(null, u.id)} wide>
                        <FormGrid>
                          <Field name="name" label="Full name" defaultValue={u.name} required />
                          <Field name="email" label="Email" type="email" defaultValue={u.email} required />
                          <Field name="phone" label="Phone" defaultValue={u.phone} />
                          <Field name="role" label="Role" options={roleOptions} defaultValue={u.role} />
                        </FormGrid>
                        <CheckboxField name="active" label="Account is active" hint="Untick to stop this person signing in. Their history is kept." defaultChecked={u.active} />
                        <PropertyChecklist properties={properties} selected={u.assignments.map((a) => a.propertyId)} />
                        <SubmitButton>Save changes</SubmitButton>
                      </FormDialog>
                      <FormDialog trigger={<><KeyRound /> Password</>} variant="ghost" size="sm" title={`Reset password for ${u.name}`} action={resetUserPassword.bind(null, u.id)}>
                        <Field name="password" label="New temporary password" required />
                        {u.totpEnabled && <CheckboxField name="resetTotp" label="Also remove two-step sign-in (lost phone)" />}
                        <SubmitButton>Reset password</SubmitButton>
                      </FormDialog>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
