import { describe, it, expect } from "vitest";
import { can, visibleTypes } from "./index";
describe("effective menu authorization", () => {
  const access = {
    enabled: ["QTN", "PO"],
    grants: ["QTN:view", "QTN:create", "INV:view", "PO:view"],
    denied: ["PO:view"],
  };
  it("requires organization enablement and action grants", () => {
    expect(can(access, "INV")).toBe(false);
    expect(can(access, "QTN")).toBe(true);
    expect(can(access, "QTN", "approve")).toBe(false);
  });
  it("honors user restrictions and filters registry", () => {
    expect(can(access, "PO")).toBe(false);
    expect(visibleTypes(access).map((t) => t.code)).toEqual(["QTN"]);
  });
  it("fails closed without permissions", () =>
    expect(visibleTypes({ enabled: ["QTN"], grants: [] })).toEqual([]));
});
