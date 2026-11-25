"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/settings/organization", label: "Organisation" },
  { href: "/settings/users", label: "Staff accounts" },
  { href: "/settings/categories", label: "Repair categories" },
  { href: "/settings/templates", label: "Inspection checklists" },
  { href: "/settings/notifications", label: "Notification log" },
  { href: "/settings/backups", label: "Backups" },
  { href: "/settings/audit", label: "Audit log" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav className="bg-muted flex gap-1 overflow-x-auto rounded-lg p-1" aria-label="Settings sections">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={pathname.startsWith(t.href) ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap",
            pathname.startsWith(t.href) ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
