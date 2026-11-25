import { Pencil, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { FormDialog } from "@/components/form-dialog";
import { CheckboxField, Field, FormGrid, SubmitButton } from "@/components/form";
import { requirePagePermission } from "@/lib/session";
import { saveCategory } from "./actions";

function CategoryFields({ c }: { c?: { name: string; description: string | null; defectTypes: string | null; active: boolean; sortOrder: number } }) {
  return (
    <>
      <FormGrid>
        <Field name="name" label="Category name" defaultValue={c?.name} required />
        <Field name="sortOrder" label="Order in lists" type="number" defaultValue={c?.sortOrder ?? 0} />
      </FormGrid>
      <Field name="description" label="What it covers" defaultValue={c?.description} />
      <Field name="defectTypes" label="Common defect types (one per line)" multiline rows={6} defaultValue={c?.defectTypes} hint="These appear as choices when logging a repair." />
      <CheckboxField name="active" label="Active" defaultChecked={c?.active ?? true} hint="Inactive categories are hidden when logging new repairs." />
      <SubmitButton>Save category</SubmitButton>
    </>
  );
}

export default async function CategoriesPage() {
  const ctx = await requirePagePermission("inspection.manage");
  const cats = await ctx.db.defectCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { jobs: true } } } });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground max-w-2xl text-sm">Repair categories and defect types used when logging repairs and in inspection checklists. Your engineers can adjust these to match how they assess buildings.</p>
        <FormDialog trigger={<><Plus /> Add category</>} title="Add repair category" action={saveCategory.bind(null, null)} wide>
          <CategoryFields />
        </FormDialog>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {cats.map((c) => (
          <Card key={c.id} className={c.active ? "gap-2" : "gap-2 opacity-60"}>
            <CardContent className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">
                    {c.name} {!c.active && <Badge variant="secondary">Inactive</Badge>}
                  </h3>
                  <p className="text-muted-foreground text-sm">{c.description}</p>
                </div>
                <FormDialog trigger={<><Pencil /> Edit</>} variant="ghost" size="sm" title={`Edit ${c.name}`} action={saveCategory.bind(null, c.id)} wide>
                  <CategoryFields c={c} />
                </FormDialog>
              </div>
              <div className="flex flex-wrap gap-1">
                {(c.defectTypes ?? "").split("\n").filter(Boolean).map((d) => (
                  <Badge key={d} variant="outline">
                    {d}
                  </Badge>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">{c._count.jobs} repairs logged</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
