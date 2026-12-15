import { describe, it, expect } from "vitest";
import { workflowInputSchema, transitionAllowed, groupDecimal } from "./index";
describe("workflow state contract", () => {
  it("allows editing/submission only in draft and never edits approved contents", () => {
    expect(transitionAllowed("draft", "edit")).toBe(true);
    expect(transitionAllowed("draft", "submit")).toBe(true);
    for (const status of [
      "pending",
      "approved",
      "rejected",
      "cancelled",
      "completed",
    ] as const) {
      expect(transitionAllowed(status, "edit")).toBe(false);
      expect(transitionAllowed(status, "submit")).toBe(false);
    }
    expect(transitionAllowed("approved", "cancel")).toBe(false);
  });
  it("rejects ambiguous approvers and empty step sequences", () => {
    const base = { documentType: "QTN", name: "Review", enabled: true };
    expect(workflowInputSchema.safeParse({ ...base, steps: [] }).success).toBe(
      false,
    );
    expect(
      workflowInputSchema.safeParse({
        ...base,
        steps: [
          {
            name: "Review",
            roleId: "11111111-1111-4111-8111-111111111111",
            userId: "22222222-2222-4222-8222-222222222222",
          },
        ],
      }).success,
    ).toBe(false);
  });
  it("groups amounts without losing their decimal strings", () => {
    expect(groupDecimal("59000", true)).toBe("59,000.00");
    expect(groupDecimal("63130.00", true)).toBe("63,130.00");
    expect(groupDecimal("999999999999.99", true)).toBe("999,999,999,999.99");
    expect(groupDecimal("59000.")).toBe("59,000.");
    expect(groupDecimal("0", true)).toBe("0.00");
  });
});
