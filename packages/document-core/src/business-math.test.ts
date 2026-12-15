import { describe, it, expect } from "vitest";
import {
  calculateDocument,
  documentInputSchema,
  validateDocumentDetails,
  decimal,
} from "./index";
describe("business document amounts and detail validation", () => {
  const base = {
    type: "INV",
    date: "2026-11-10",
    party: "Customer",
    taxRate: "7",
    items: [
      {
        description: "Service",
        quantity: "1",
        unitPrice: "107",
        discount: "0",
      },
    ],
  };
  it("extracts included tax before calculating withholding and net payable", () => {
    const result = calculateDocument(
      documentInputSchema.parse({
        ...base,
        details: { taxMode: "inclusive", withholdingRate: "3" },
      }),
    );
    expect(result.subtotal).toBe("100.00");
    expect(result.tax).toBe("7.00");
    expect(result.total).toBe("107.00");
    expect(result.withholding).toBe("3.00");
    expect(result.netPayable).toBe("104.00");
  });
  it("rounds fractional withholding without floating-point drift", () => {
    const result = calculateDocument(
      documentInputSchema.parse({
        ...base,
        items: [
          {
            description: "Tiny amount",
            quantity: "3",
            unitPrice: "0.10",
            discount: "0",
          },
        ],
        details: { taxMode: "none", withholdingRate: "3" },
      }),
    );
    expect(result.total).toBe("0.30");
    expect(result.withholding).toBe("0.01");
    expect(result.netPayable).toBe("0.29");
  });
  it("rejects an invoice due before its document date and an incomplete contract", () => {
    expect(() =>
      validateDocumentDetails(
        documentInputSchema.parse({
          ...base,
          details: { dueDate: "2026-11-09" },
        }),
      ),
    ).toThrow("DATE_BEFORE_DOCUMENT");
    expect(() =>
      validateDocumentDetails(
        documentInputSchema.parse({ ...base, type: "CON" }),
      ),
    ).toThrow("CONTRACT_DETAILS_REQUIRED");
  });
  it("requires withholding certificate income details and a nonzero supplied rate", () => {
    expect(() =>
      validateDocumentDetails(
        documentInputSchema.parse({ ...base, type: "WHT" }),
      ),
    ).toThrow("WITHHOLDING_DETAILS_REQUIRED");
    expect(() =>
      validateDocumentDetails(
        documentInputSchema.parse({
          ...base,
          type: "WHT",
          details: { withholdingRate: "3", incomeType: "Service" },
        }),
      ),
    ).not.toThrow();
  });
  it("formats negative adjustments correctly", () => {
    expect(decimal(-123n)).toBe("-1.23");
    expect(decimal(-1n)).toBe("-0.01");
  });
});
