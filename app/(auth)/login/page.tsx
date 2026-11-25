import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { getCtx } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const ctx = await getCtx();
  if (ctx) redirect(ctx.role === "TENANT" ? "/portal" : "/dashboard");
  const { next } = await searchParams;
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-primary/10 to-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="bg-primary text-primary-foreground mb-3 grid size-14 place-items-center rounded-2xl shadow">
            <Building2 className="size-7" />
          </span>
          <h1 className="text-2xl font-bold">PropertyDesk</h1>
          <p className="text-muted-foreground text-sm">Rent, repairs and records in one place</p>
        </div>
        <div className="bg-card rounded-2xl border p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold">Sign in to your account</h2>
          <LoginForm next={next} />
        </div>
        <p className="text-muted-foreground mt-6 text-center text-xs">Forgot your password? Ask the account owner or your support team to reset it.</p>
      </div>
    </div>
  );
}
