import Link from "next/link";
import { Building2, LogOut } from "lucide-react";
import { requireTenant } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/app/(app)/sign-out";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "My home", template: "%s · Tenant portal" } };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireTenant();
  return (
    <div className="bg-background min-h-dvh">
      <header className="bg-card border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/portal" className="flex min-w-0 items-center gap-2">
            <span className="bg-primary text-primary-foreground rounded-lg p-1.5">
              <Building2 className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{ctx.org.name}</span>
              <span className="text-muted-foreground block text-xs">Tenant portal</span>
            </span>
          </Link>
          <nav className="flex items-center gap-1 text-sm" aria-label="Portal">
            <Link href="/portal" className="hover:bg-accent rounded-md px-2 py-1.5">
              Home
            </Link>
            <Link href="/portal/account" className="hover:bg-accent rounded-md px-2 py-1.5">
              Password
            </Link>
            <form action={signOutAction}>
              <Button variant="ghost" size="sm" aria-label="Sign out">
                <LogOut /> <span className="hidden sm:inline">Sign out</span>
              </Button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </div>
  );
}
