import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/session";
import { navFor } from "@/lib/nav";
import { ROLES } from "@/lib/constants";
import { signOutAction } from "./sign-out";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaff();
  const unread = await ctx.db.notification.count({ where: { userId: ctx.user.id, channel: "IN_APP", readAt: null } });
  return (
    <AppShell
      items={navFor(ctx.can)}
      orgName={ctx.org.name}
      user={{ name: ctx.user.name, role: ROLES.labels[ctx.role] }}
      unread={unread}
      signOutAction={signOutAction}
    >
      {ctx.user.mustChangePassword && (
        <div role="alert" className="border-warning/40 bg-warning/10 mb-4 rounded-lg border px-4 py-3 text-sm">
          You are using a temporary password. Please{" "}
          <Link href="/account" className="font-medium underline">
            choose your own password
          </Link>{" "}
          now.
        </div>
      )}
      {children}
    </AppShell>
  );
}
