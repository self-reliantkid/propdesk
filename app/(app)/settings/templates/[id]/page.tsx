import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormDialog } from "@/components/form-dialog";
import { ConfirmAction } from "@/components/confirm-action";
import { CheckboxField, Field, FormGrid, SubmitButton } from "@/components/form";
import { requirePagePermission } from "@/lib/session";
import { deleteTemplateItem, moveTemplateItem, saveTemplate, saveTemplateItem } from "../actions";
import { ActionButton } from "@/components/action-button";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePagePermission("inspection.manage");
  const { id } = await params;
  const t = await ctx.db.inspectionTemplate.findUnique({ where: { id }, include: { items: { include: { category: { select: { name: true } } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } });
  if (!t) notFound();
  const cats = (await ctx.db.defectCategory.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } })).map((c) => ({ value: c.id, label: c.name }));
  const sections = Array.from(new Set(t.items.map((i) => i.section)));
  const itemFields = (i?: (typeof t.items)[number]) => (
    <>
      <FormGrid>
        <Field name="section" label="Section" defaultValue={i?.section ?? sections[sections.length - 1]} required placeholder="e.g. Roof" />
        <Field name="categoryId" label="Repair category" options={cats} emptyOption="None" defaultValue={i?.categoryId} />
      </FormGrid>
      <Field name="label" label="What to check" defaultValue={i?.label} required />
      <Field name="guidance" label="Guidance for the inspector" defaultValue={i?.guidance} multiline rows={2} />
      <SubmitButton>Save item</SubmitButton>
    </>
  );
  return (
    <div className="space-y-4">
      <Link href="/settings/templates" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ChevronLeft className="size-4" /> All checklists
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">{t.name}</h2>
          <p className="text-muted-foreground text-sm">{t.description}</p>
        </div>
        <div className="flex gap-2">
          <FormDialog trigger={<><Pencil /> Rename</>} variant="outline" title="Edit checklist" action={saveTemplate.bind(null, id)}>
            <Field name="name" label="Name" defaultValue={t.name} required />
            <Field name="description" label="Description" defaultValue={t.description} multiline />
            <CheckboxField name="active" label="Active" defaultChecked={t.active} />
            <SubmitButton>Save</SubmitButton>
          </FormDialog>
          <FormDialog trigger={<><Plus /> Add item</>} title="Add checklist item" action={saveTemplateItem.bind(null, id, null)} wide>
            {itemFields()}
          </FormDialog>
        </div>
      </div>
      {sections.map((s) => (
        <Card key={s} className="gap-2">
          <CardHeader>
            <CardTitle>{s}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {t.items
                .filter((i) => i.section === s)
                .map((i) => (
                  <li key={i.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{i.label}</p>
                      <p className="text-muted-foreground text-xs">
                        {i.category?.name ?? "No category"}
                        {i.guidance ? ` · ${i.guidance}` : ""}
                      </p>
                    </div>
                    <ActionButton action={moveTemplateItem.bind(null, i.id, -1)} label="Move up" icon={<ArrowUp className="size-4" />} />
                    <ActionButton action={moveTemplateItem.bind(null, i.id, 1)} label="Move down" icon={<ArrowDown className="size-4" />} />
                    <FormDialog trigger={<Pencil className="size-4" />} variant="ghost" size="icon" title="Edit item" action={saveTemplateItem.bind(null, id, i.id)} wide>
                      {itemFields(i)}
                    </FormDialog>
                    <ConfirmAction action={deleteTemplateItem.bind(null, i.id)} title="Remove this item?" description="Past inspections keep their copy of the item." confirmLabel="Remove" variant="ghost" size="icon">
                      <Trash2 className="size-4" />
                      <span className="sr-only">Remove</span>
                    </ConfirmAction>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      ))}
      {t.items.length === 0 && <p className="text-muted-foreground text-sm">No items yet. Add the first item.</p>}
    </div>
  );
}
