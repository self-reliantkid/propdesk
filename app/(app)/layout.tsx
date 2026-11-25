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
      {children}
    </AppShell>
  );
}
