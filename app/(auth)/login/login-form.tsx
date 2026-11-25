"use client";
import { useActionState, useEffect } from "react";
import { AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { loginAction } from "./actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(loginAction, {});
  const needCode = Boolean(state.data?.needCode);
  useEffect(() => {
    // full navigation so the new session cookie is picked up everywhere
    if (state.ok && state.redirectTo) window.location.assign(state.redirectTo);
  }, [state]);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && (
        <Alert variant="destructive" aria-live="assertive">
          <AlertCircle />
          <div>{state.error}</div>
        </Alert>
      )}
      <input type="hidden" name="next" value={next ?? ""} />
      <div className="space-y-1.5">
        <Label htmlFor="email">Email address</Label>
        <Input id="email" name="email" type="email" autoComplete="username" defaultValue={state.values?.email} required aria-invalid={state.fieldErrors?.email ? true : undefined} className="h-12 text-base" />
        {state.fieldErrors?.email && <p className="text-destructive text-sm">{state.fieldErrors.email}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={state.fieldErrors?.password ? true : undefined} className="h-12 text-base" />
        {state.fieldErrors?.password && <p className="text-destructive text-sm">{state.fieldErrors.password}</p>}
      </div>
      {needCode && (
        <div className="bg-muted/50 space-y-1.5 rounded-lg border p-3">
          <Label htmlFor="code" className="flex items-center gap-2">
            <ShieldCheck className="text-primary size-4" /> 6-digit code from your authenticator app
          </Label>
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus className="h-12 text-center text-xl tracking-[0.4em]" />
          <p className="text-muted-foreground text-xs">Two-step sign-in is switched on for this account. Enter your password again together with the code.</p>
        </div>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
