import type { NavItem } from "@/components/app-shell";
import type { Permission } from "./permissions";

const ALL: (NavItem & { perm: Permission })[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", perm: "property.view" },
  { href: "/properties", label: "Properties", icon: "properties", perm: "property.view", group: "Property" },
  { href: "/tenants", label: "Tenants", icon: "tenants", perm: "tenant.view", group: "Property" },
  { href: "/leases", label: "Leases", icon: "leases", perm: "lease.view", group: "Property" },
  { href: "/rent", label: "Rent", icon: "rent", perm: "rent.view", group: "Money" },
  { href: "/expenses", label: "Expenses", icon: "expenses", perm: "expense.view", group: "Money" },
  { href: "/finances", label: "Profit & loss", icon: "finances", perm: "reports.financial", group: "Money" },
  { href: "/maintenance", label: "Repairs", icon: "maintenance", perm: "maintenance.view", group: "Buildings" },
  { href: "/inspections", label: "Inspections", icon: "inspections", perm: "inspection.view", group: "Buildings" },
  { href: "/schedules", label: "Preventive plan", icon: "schedules", perm: "inspection.view", group: "Buildings" },
  { href: "/contractors", label: "Contractors", icon: "contractors", perm: "contractor.view", group: "Buildings" },
  { href: "/reports", label: "Reports", icon: "reports", perm: "reports.operational", group: "Admin" },
  { href: "/data", label: "Import & export", icon: "data", perm: "data.export", group: "Admin" },
  { href: "/settings", label: "Settings", icon: "settings", perm: "inspection.manage", group: "Admin" },
];

export function navFor(can: (p: Permission) => boolean): NavItem[] {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return ALL.filter((i) => can(i.perm)).map(({ perm, ...rest }) => rest);
}
