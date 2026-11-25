"use client";
// Form building blocks used by every screen: ActionForm wires a server action to a form,
// shows a friendly error banner, field-level messages, a success toast and keeps typed values.
import * as React from "react";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, Loader2 } from "lucide-react";
import type { ActionState } from "@/lib/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Action = (state: ActionState, fd: FormData) => Promise<ActionState>;
const FormCtx = React.createContext<ActionState>({});
export const useFormState = () => React.useContext(FormCtx);

export function ActionForm({
  action,
  children,
  className,
  successMessage = "Saved.",
  onSuccess,
  resetOnSuccess = false,
  encType,
  id,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  successMessage?: string | null;
  onSuccess?: (state: ActionState) => void;
  resetOnSuccess?: boolean;
  encType?: string;
  id?: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const cfg = useRef({ successMessage, onSuccess, resetOnSuccess });
  cfg.current = { successMessage, onSuccess, resetOnSuccess };

  // Side effects run inside the action itself (not in an effect on the returned state), so they
  // still happen if the surrounding tree re-renders or remounts after the server revalidates.
  const [state, formAction] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await action(prev, fd);
    const c = cfg.current;
    if (r.ok) {
      const msg = r.message ?? c.successMessage;
      if (msg) toast.success(msg);
      if (c.resetOnSuccess) ref.current?.reset();
      c.onSuccess?.(r);
      if (r.redirectTo) router.push(r.redirectTo);
      else router.refresh();
    }
    return r;
  }, {});

  useEffect(() => {
    if (state.error) ref.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state]);

  return (
    <FormCtx.Provider value={state}>
      <form ref={ref} action={formAction} className={cn("space-y-4", className)} encType={encType} id={id} noValidate>
        {state.error && (
          <Alert variant="destructive" aria-live="assertive">
            <AlertCircle />
            <div>{state.error}</div>
          </Alert>
        )}
        {children}
      </form>
    </FormCtx.Provider>
  );
}

type Option = { value: string; label: string };

export function Field({
  name,
  label,
  hint,
  type = "text",
  defaultValue,
  required,
  options,
  placeholder,
  multiline,
  rows,
  className,
  inputMode,
  step,
  min,
  max,
  autoComplete,
  emptyOption,
  disabled,
  accept,
  multiple,
  prefix,
}: {
  name: string;
  label: string;
  hint?: string;
  type?: string;
  defaultValue?: string | number | null;
  required?: boolean;
  options?: Option[];
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  className?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  step?: string;
  min?: string;
  max?: string;
  autoComplete?: string;
  emptyOption?: string;
  disabled?: boolean;
  accept?: string;
  multiple?: boolean;
  prefix?: string;
}) {
  const state = useFormState();
  const error = state.fieldErrors?.[name];
  const value = state.values?.[name] ?? (defaultValue === null || defaultValue === undefined ? "" : String(defaultValue));
  const id = `f-${name}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    required,
    disabled,
  } as const;

  let control: React.ReactNode;
  if (options) {
    control = (
      <NativeSelect {...common} defaultValue={value} key={value}>
        {emptyOption !== undefined && <option value="">{emptyOption}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    );
  } else if (multiline) {
    control = <Textarea {...common} defaultValue={value} rows={rows ?? 3} placeholder={placeholder} />;
  } else if (type === "file") {
    control = <Input {...common} type="file" accept={accept} multiple={multiple} className="h-auto py-2" />;
  } else {
    const input = (
      <Input
        {...common}
        type={type}
        defaultValue={value}
        placeholder={placeholder}
        inputMode={inputMode ?? (type === "money" ? "decimal" : undefined)}
        step={step}
        min={min}
        max={max}
        autoComplete={autoComplete}
        className={prefix ? "pl-14" : undefined}
      />
    );
    control = prefix ? (
      <div className="relative">
        <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-0 flex w-12 items-center justify-center border-r text-xs font-medium">
          {prefix}
        </span>
        {input}
      </div>
    ) : (
      input
    );
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive" aria-hidden>*</span>}
      </Label>
      {control}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

/** Money field: plain text input with decimal keypad and currency prefix. */
export function MoneyField(props: Omit<React.ComponentProps<typeof Field>, "type" | "defaultValue"> & { defaultValue?: number | null; currency?: string }) {
  const { defaultValue, currency = "GHS", ...rest } = props;
  return (
    <Field
      {...rest}
      type="text"
      inputMode="decimal"
      prefix={currency}
      defaultValue={defaultValue === null || defaultValue === undefined ? "" : (defaultValue / 100).toFixed(2).replace(/\.00$/, "")}
      placeholder={props.placeholder ?? "0.00"}
    />
  );
}

export function CheckboxField({ name, label, defaultChecked, hint }: { name: string; label: string; defaultChecked?: boolean; hint?: string }) {
  const state = useFormState();
  const checked = state.values ? state.values[name] === "on" : defaultChecked;
  return (
    <label className="flex items-start gap-3 rounded-lg border p-3">
      <input type="checkbox" id={`f-${name}`} name={name} defaultChecked={checked} className="accent-primary mt-0.5 size-5" key={String(checked)} />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="text-muted-foreground block text-xs">{hint}</span>}
      </span>
    </label>
  );
}

export function SubmitButton({
  children = "Save",
  pendingText = "Saving…",
  className,
  variant,
  size = "lg",
  name,
  value,
}: {
  children?: React.ReactNode;
  pendingText?: string;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className={cn("w-full sm:w-auto", className)} variant={variant} size={size} name={name} value={value}>
      {pending && <Loader2 className="animate-spin" />}
      {pending ? pendingText : children}
    </Button>
  );
}

export function FormGrid({ children, cols = 2 }: { children: React.ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={cn("grid gap-4", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-2 lg:grid-cols-3")}>{children}</div>;
}

export function FormSection({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="text-muted-foreground text-sm">{description}</p>}
      </div>
      {children}
    </fieldset>
  );
}

export function Hidden({ name, value }: { name: string; value: string | number | null | undefined }) {
  return <input type="hidden" name={name} value={value ?? ""} />;
}
