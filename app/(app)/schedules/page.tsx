import Link from "next/link";
import { CalendarClock, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { FormDialog } from "@/components/form-dialog";
import { ConfirmAction } from "@/components/confirm-action";
import { ActionButton } from "@/components/action-button";
import { CheckboxField, Field, FormGrid, SubmitButton } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission, propertyScope } from "@/lib/session";
import { jobFormData } from "@/lib/services/job-form-data";
import { SCHEDULE_KINDS, labelOf } from "@/lib/constants";
import { addMonths, diffDays, formatDate, todayIn, toDateInput } from "@/lib/dates";
import { deleteSchedule, runSchedulesNow, saveSchedule } from "./actions";

export const metadata = { title: "Preventive maintenance" };

const PRESETS = [
  { title: "Roof inspection before rainy season", months: 6 },
  { title: "Gutter and drain cleaning", months: 3 },
  { title: "Plumbing check (leaks, tanks, pumps)", months: 6 },
  { title: "Electrical safety check", months: 12 },
  { title: "Structural check (cracks, damp)", months: 12 },
  { title: "Septic tank emptying", months: 12 },
  { title: "Fire extinguisher service", months: 12 },
  { title: "External repainting", months: 60 },
];

export default async function SchedulesPage() {
  const ctx = await requirePagePermission("inspection.view");
  const [schedules, form, templates] = await Promise.all([
    ctx.db.preventiveSchedule.findMany({
      where: propertyScope(ctx),
      include: { property: { select: { name: true } }, category: { select: { name: true } }, template: { select: { name: true } }, assignedUser: { select: { name: true } } },
      orderBy: { nextDueDate: "asc" },
    }),
    jobFormData(ctx),
    ctx.db.inspectionTemplate.findMany({ where: { active: true }, select: { id: true, name: true } }),
  ]);
  const today = todayIn(ctx.org.timezone);
  const canManage = ctx.can("schedule.manage");
  type S = (typeof schedules)[number];
  const fields = (s?: S) => (
    <>
      <Field name="title" label="What needs doing" defaultValue={s?.title} required hint={!s ? `Ideas: ${PRESETS.map((p) => p.title).slice(0, 4).join(", ")}…` : undefined} />
      <FormGrid>
        <Field name="propertyId" label="Property" options={form.properties.map(({ value, label }) => ({ value, label }))} defaultValue={s?.propertyId} required />
        <Field name="kind" label="Creates a" options={SCHEDULE_KINDS.list} defaultValue={s?.kind ?? "TASK"} />
        <Field name="categoryId" label="Category" options={form.categories.map(({ value, label }) => ({ value, label }))} emptyOption="None" defaultValue={s?.categoryId} />
        <Field name="templateId" label="Checklist (for inspections)" options={templates.map((t) => ({ value: t.id, label: t.name }))} emptyOption="None" defaultValue={s?.templateId} />
        <Field name="intervalMonths" label="Repeat every (months)" type="number" min="1" defaultValue={s?.intervalMonths ?? 6} required />
        <Field name="nextDueDate" label="Next due date" type="date" defaultValue={toDateInput(s?.nextDueDate ?? addMonths(today, 1))} required />
        <Field name="leadDays" label="Create the task this many days early" type="number" min="0" defaultValue={s?.leadDays ?? 14} />
        <Field name="assignedUserId" label="Assign to" options={form.staff} emptyOption="Nobody" defaultValue={s?.assignedUserId} />
      </FormGrid>
      <Field name="description" label="Instructions" multiline defaultValue={s?.description} />
      <CheckboxField name="active" label="Active" defaultChecked={s?.active ?? true} />
      <SubmitButton>Save schedule</SubmitButton>
    </>
  );
  return (
    <>
      <PageHeader
        title="Preventive maintenance plan"
        description="Regular checks of roofs, plumbing, electrics and structure. Tasks and reminders are created automatically before each due date."
        actions={
          canManage && (
            <>
              <ActionButton action={runSchedulesNow} label="Create due tasks now" variant="outline" size="lg" icon={<Play />}>
                Create due tasks now
              </ActionButton>
              {form.properties.length > 0 && (
                <FormDialog trigger={<><Plus /> Add schedule</>} size="lg" title="Add a preventive schedule" action={saveSchedule.bind(null, null)} wide>
                  {fields()}
                </FormDialog>
              )}
            </>
          )
        }
      />
      {schedules.length === 0 ? (
        <EmptyState icon={CalendarClock} title="No preventive schedules yet" description="Add regular checks such as a roof inspection every 6 months or an electrical check every year." />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Check</TableHead>
                <TableHead className="hidden md:table-cell">Every</TableHead>
                <TableHead>Next due</TableHead>
                {canManage && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {schedules.map((s) => {
                const days = diffDays(s.nextDueDate, today);
                return (
                  <TableRow key={s.id} className={s.active ? "" : "opacity-60"}>
                    <TableCell>
                      <p className="font-medium">{s.title}</p>
                      <p className="text-muted-foreground text-xs">
                        <Link href={`/properties/${s.propertyId}`} className="hover:underline">
                          {s.property.name}
                        </Link>{" "}
                        · {labelOf(SCHEDULE_KINDS, s.kind)}
                        {s.category ? ` · ${s.category.name}` : ""}
                        {s.template ? ` · ${s.template.name}` : ""}
                        {s.assignedUser ? ` · ${s.assignedUser.name}` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{s.intervalMonths} months</TableCell>
                    <TableCell>
                      {formatDate(s.nextDueDate, ctx.org.dateFormat)}
                      <div>
                        {!s.active ? <Badge variant="secondary">Paused</Badge> : days < 0 ? <Badge variant="destructive">{-days} days overdue</Badge> : days <= s.leadDays ? <Badge variant="warning">in {days} days</Badge> : <span className="text-muted-foreground text-xs">in {days} days</span>}
                      </div>
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <FormDialog trigger={<Pencil className="size-4" />} variant="ghost" size="icon" title="Edit schedule" action={saveSchedule.bind(null, s.id)} wide>
                            {fields(s)}
                          </FormDialog>
                          <ConfirmAction action={deleteSchedule.bind(null, s.id)} title="Delete this schedule?" description="Tasks already created are kept." confirmLabel="Delete" variant="ghost" size="icon">
                            <Trash2 className="size-4" />
                            <span className="sr-only">Delete</span>
                          </ConfirmAction>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
