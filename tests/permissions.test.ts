import { describe, expect, it } from "vitest";
import { can, ROLE_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";

describe("role permissions", () => {
  it("owner can do everything except use the tenant portal", () => {
    for (const p of PERMISSIONS) expect(can("OWNER", p)).toBe(p !== "portal.use");
  });

  it("manager cannot see sensitive financial reports or manage users", () => {
    expect(can("MANAGER", "reports.financial")).toBe(false);
    expect(can("MANAGER", "user.manage")).toBe(false);
    expect(can("MANAGER", "settings.manage")).toBe(false);
    expect(can("MANAGER", "backup.manage")).toBe(false);
    expect(can("MANAGER", "rent.record")).toBe(true);
    expect(can("MANAGER", "expense.edit")).toBe(true);
    expect(can("MANAGER", "reports.operational")).toBe(true);
  });

  it("caretaker can log and update maintenance but sees no financial data", () => {
    expect(can("CARETAKER", "maintenance.create")).toBe(true);
    expect(can("CARETAKER", "maintenance.update")).toBe(true);
    expect(can("CARETAKER", "property.view")).toBe(true);
    for (const p of ["rent.view", "rent.record", "expense.view", "reports.financial", "reports.operational", "maintenance.costs", "tenant.view", "lease.view", "data.export"] as const) {
      expect(can("CARETAKER", p)).toBe(false);
    }
  });

  it("tenant can only use the portal", () => {
    expect([...ROLE_PERMISSIONS.TENANT]).toEqual(["portal.use"]);
  });

  it("unknown or missing roles have no permissions", () => {
    expect(can(undefined, "property.view")).toBe(false);
    expect(can("HACKER", "property.view")).toBe(false);
  });
});
