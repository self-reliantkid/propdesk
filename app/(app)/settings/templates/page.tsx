import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FormDialog } from "@/components/form-dialog";
import { CheckboxField, Field, SubmitButton } from "@/components/form";
import { requirePagePermission } from "@/lib/session";
import { saveTemplate } from "./actions";

export default async function TemplatesPage() {
  const ctx = await requirePagePermission("inspection.manage");
  const templates = await ctx.db.inspectionTemplate.findMany({ include: { _count: { select: { items: true, inspections: true } } }, orderBy: { name: "asc" } });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground max-w-2xl text-sm">Checklists used for property inspections. Each item is rated Good / Fair / Poor / Critical during an inspection.</p>
        <FormDialog trigger={<><Plus /> New checklist</>} title="New inspection checklist" action={saveTemplate.bind(null, null)}>
          <Field name="name" label="Name" required />
          <Field name="description" label="Description" multiline />
          <CheckboxField name="active" label="Active" defaultChecked />
          <SubmitButton>Create checklist</SubmitButton>
        </FormDialog>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {templates.map((t) => (
          <Link key={t.id} href={`/settings/templates/${t.id}`}>
            <Card className="hover:border-primary/50 h-full gap-2">
              <CardContent>
                <h3 className="flex items-center gap-2 font-semibold">
                  <ClipboardList className="size-4" /> {t.name} {!t.active && <Badge variant="secondary">Inactive</Badge>}
                </h3>
                <p className="text-muted-foreground text-sm">{t.description}</p>
                <p className="text-muted-foreground mt-2 text-xs">
                  {t._count.items} items · used in {t._count.inspections} inspections
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
