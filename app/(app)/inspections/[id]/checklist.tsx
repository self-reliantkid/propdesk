"use client";
import { ActionForm, SubmitButton, useFormState } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/lib/actions";

type Item = { id: string; section: string; label: string; category: string | null; rating: string | null; notes: string | null; repairNeeded: boolean; estimatedCost: number | null };

const RATINGS = [
  { v: "GOOD", label: "Good", cls: "peer-checked:bg-success peer-checked:text-white peer-checked:border-success" },
  { v: "FAIR", label: "Fair", cls: "peer-checked:bg-info peer-checked:text-white peer-checked:border-info" },
  { v: "POOR", label: "Poor", cls: "peer-checked:bg-warning peer-checked:text-black peer-checked:border-warning" },
  { v: "CRITICAL", label: "Critical", cls: "peer-checked:bg-destructive peer-checked:text-white peer-checked:border-destructive" },
  { v: "NA", label: "N/A", cls: "peer-checked:bg-muted-foreground peer-checked:text-white" },
];

function CostError({ id }: { id: string }) {
  const s = useFormState();
  const e = s.fieldErrors?.[`cost_${id}`];
  return e ? <p className="text-destructive text-xs">{e}</p> : null;
}

export function Checklist({ action, items, summary, readOnly, showCosts, currency }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; items: Item[]; summary: string | null; readOnly: boolean; showCosts: boolean; currency: string }) {
  const sections = Array.from(new Set(items.map((i) => i.section)));
  return (
    <ActionForm action={action} successMessage={null}>
      <fieldset disabled={readOnly} className="space-y-4">
        {sections.map((s) => (
          <section key={s} className="bg-card rounded-xl border">
            <h3 className="bg-muted/50 rounded-t-xl border-b px-4 py-2 font-semibold">{s}</h3>
            <ul className="divide-y">
              {items
                .filter((i) => i.section === s)
                .map((i) => (
                  <li key={i.id} className="space-y-2 p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium">{i.label}</p>
                      {i.category && <span className="text-muted-foreground text-xs">{i.category}</span>}
                    </div>
                    <div role="radiogroup" aria-label={`Condition of ${i.label}`} className="grid grid-cols-5 gap-1.5">
                      {RATINGS.map((r) => (
                        <label key={r.v} className="relative">
                          <input type="radio" name={`rating_${i.id}`} value={r.v} defaultChecked={i.rating === r.v} className="peer sr-only" />
                          <span className={cn("block cursor-pointer rounded-lg border py-2 text-center text-sm font-medium transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring", r.cls)}>{r.label}</span>
                        </label>
                      ))}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_auto_10rem] sm:items-start">
                      <Textarea name={`notes_${i.id}`} defaultValue={i.notes ?? ""} rows={1} placeholder="Notes (what you saw)" aria-label={`Notes for ${i.label}`} className="min-h-10" />
                      <label className="flex h-10 items-center gap-2 text-sm whitespace-nowrap">
                        <input type="checkbox" name={`repair_${i.id}`} defaultChecked={i.repairNeeded} className="accent-primary size-5" /> Needs repair
                      </label>
                      {showCosts && (
                        <div>
                          <Input name={`cost_${i.id}`} defaultValue={i.estimatedCost != null ? (i.estimatedCost / 100).toString() : ""} inputMode="decimal" placeholder={`Est. cost ${currency}`} aria-label={`Estimated repair cost for ${i.label}`} />
                          <CostError id={i.id} />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        ))}
        <div className="space-y-1.5">
          <Label htmlFor="summary">Overall summary</Label>
          <Textarea id="summary" name="summary" defaultValue={summary ?? ""} rows={3} placeholder="General condition, main concerns, recommendations" />
        </div>
      </fieldset>
      {!readOnly && (
        <div className="bg-background/95 sticky bottom-0 z-10 flex flex-col gap-2 border-t py-3 backdrop-blur sm:flex-row">
          <SubmitButton name="intent" value="save" variant="outline" pendingText="Saving…">
            Save progress
          </SubmitButton>
          <SubmitButton name="intent" value="complete" pendingText="Completing…">
            Complete inspection
          </SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}
