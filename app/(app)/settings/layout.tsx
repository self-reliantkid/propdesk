import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/session";
import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePagePermission("inspection.manage");
  const tabs = [
    ctx.can("settings.manage") && { href: "/settings/organization", label: "Organisation" },
    ctx.can("user.manage") && { href: "/settings/users", label: "Staff accounts" },
    { href: "/settings/categories", label: "Repair categories" },
    { href: "/settings/templates", label: "Inspection checklists" },
    ctx.can("settings.manage") && { href: "/settings/notifications", label: "Notification log" },
    ctx.can("backup.manage") && { href: "/settings/backups", label: "Backups" },
    ctx.can("audit.view") && { href: "/settings/audit", label: "Audit log" },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <div>
      <PageHeader title="Settings" description="Organisation details, staff accounts, repair categories, checklists and backups." />
      <SettingsNav tabs={tabs} />
      <div className="mt-5">{children}</div>
    </div>
  );
}
