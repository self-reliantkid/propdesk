import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/session";

export default async function SettingsIndex() {
  const ctx = await requirePagePermission("inspection.manage");
  redirect(ctx.can("settings.manage") ? "/settings/organization" : "/settings/categories");
}
