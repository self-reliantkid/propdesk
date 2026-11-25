"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell,
  Building2,
  ClipboardCheck,
  Database,
  FileBarChart,
  HardHat,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  Users,
  Wallet,
  Wrench,
  CalendarClock,
  FileSignature,
  TrendingUp,
  UserCircle,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const ICONS = {
  dashboard: LayoutDashboard,
  properties: Building2,
  tenants: Users,
  leases: FileSignature,
  rent: Wallet,
  maintenance: Wrench,
  contractors: HardHat,
  inspections: ClipboardCheck,
  schedules: CalendarClock,
  expenses: Receipt,
  finances: TrendingUp,
  reports: FileBarChart,
  data: Database,
  settings: Settings,
  notifications: Bell,
} as const;

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group?: string };

function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  let lastGroup: string | undefined;
  return (
    <nav className="flex flex-col gap-0.5 p-3" aria-label="Main">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        const header = item.group && item.group !== lastGroup ? item.group : null;
        lastGroup = item.group;
        return (
          <div key={item.href}>
            {header && <p className="text-muted-foreground mt-4 mb-1 px-3 text-xs font-semibold uppercase tracking-wider">{header}</p>}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium transition-colors",
                active ? "bg-primary text-primary-foreground" : "hover:bg-accent text-foreground/80",
              )}
            >
              <Icon className="size-5 shrink-0" />
              {item.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

export function AppShell({
  items,
  orgName,
  user,
  unread,
  signOutAction,
  children,
}: {
  items: NavItem[];
  orgName: string;
  user: { name: string; role: string };
  unread: number;
  signOutAction: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const brand = (
    <Link href="/dashboard" className="flex items-center gap-2 px-5 py-4" onClick={() => setOpen(false)}>
      <span className="bg-primary text-primary-foreground grid size-9 place-items-center rounded-lg">
        <Building2 className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block font-bold leading-tight">PropertyDesk</span>
        <span className="text-muted-foreground block truncate text-xs">{orgName}</span>
      </span>
    </Link>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-2">
        Skip to content
      </a>
      <aside className="bg-sidebar sticky top-0 hidden h-dvh overflow-y-auto border-r lg:block">
        {brand}
        <NavLinks items={items} />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          {brand}
          <NavLinks items={items} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-col">
        <header data-app-header className="bg-background/90 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 backdrop-blur sm:px-5">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-6" />
          </Button>
          <span className="font-semibold lg:hidden">PropertyDesk</span>
          <div className="ml-auto flex items-center gap-1">
            <Button asChild variant="ghost" size="icon" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
              <Link href="/notifications" className="relative">
                <Bell className="size-5" />
                {unread > 0 && (
                  <span className="bg-destructive absolute top-1 right-1 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2">
                  <UserCircle className="size-6" />
                  <span className="hidden max-w-40 truncate sm:inline">{user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate">{user.name}</span>
                  <span className="text-muted-foreground block text-xs font-normal">{user.role}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/account">My account &amp; password</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <form action={signOutAction}>
                  <button type="submit" className="hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm">
                    <LogOut className="size-4" /> Sign out
                  </button>
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
