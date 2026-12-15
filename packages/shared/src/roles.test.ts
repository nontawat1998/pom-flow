import { it, expect } from "vitest";
import { roleTemplates, canManageMembers } from "./index";
it("limits administration to owner/admin system roles", () => {
  expect(canManageMembers("owner")).toBe(true);
  expect(canManageMembers("admin")).toBe(true);
  for (const role of [
    "sales",
    "purchasing",
    "approver",
    "viewer",
    undefined,
    null,
    "Owner",
  ])
    expect(canManageMembers(role)).toBe(false);
});
it("separates sales, purchasing, approval and read-only grants", () => {
  expect(roleTemplates.sales).not.toContain("PO:create");
  expect(roleTemplates.purchasing).not.toContain("QTN:create");
  expect(roleTemplates.approver).not.toContain("PO:create");
  expect(roleTemplates.viewer.every((grant) => grant.endsWith(":view"))).toBe(
    true,
  );
  for (const role of ["sales", "purchasing", "approver", "viewer"] as const)
    expect(roleTemplates[role]).not.toContain("settings:configure");
});
