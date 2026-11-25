import { PageHeader } from "@/components/page-header";
import { requirePagePermission } from "@/lib/session";
import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requirePagePermission("settings.manage");
  return (
    <div>
      <PageHeader title="Settings" description="Manage your organisation, staff accounts, repair categories, checklists and backups." />
      <SettingsNav />
      <div className="mt-5">{children}</div>
    </div>
  );
}
