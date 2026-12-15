import { describe, it, expect } from "vitest";
import { calculateDocument, documentInputSchema } from "./index";
const input = (items: unknown, taxRate = "7") =>
  documentInputSchema.parse({
    type: "QTN",
    date: "2026-11-09",
    party: "Customer",
    taxRate,
    items,
  });
describe("exact financial calculations", () => {
  it("calculates decimal quantities without floating-point drift", () => {
    const result = calculateDocument(
      input([
        {
          description: "Item",
          quantity: "3",
          unitPrice: "0.10",
          discount: "0",
        },
      ]),
    );
    expect(result.subtotal).toBe("0.30");
    expect(result.tax).toBe("0.02");
    expect(result.total).toBe("0.32");
  });
  it("rounds half up per line and applies discount before tax", () => {
    const result = calculateDocument(
      input(
        [
          {
            description: "Item",
            quantity: "0.125",
            unitPrice: "1",
            discount: "0.03",
          },
        ],
        "0",
      ),
    );
    expect(result.total).toBe("0.10");
  });
  it("rejects discount exceeding line amount", () =>
    expect(() =>
      calculateDocument(
        input([
          {
            description: "Item",
            quantity: "1",
            unitPrice: "1",
            discount: "1.01",
          },
        ]),
      ),
    ).toThrow("DISCOUNT_EXCEEDS_LINE"));
  it("rejects exponent amounts, zero quantity and invalid calendar dates", () => {
    for (const quantity of ["0", "-1", "1e4"])
      expect(() =>
        input([{ description: "Item", quantity, unitPrice: "1" }]),
      ).toThrow();
    expect(
      documentInputSchema.safeParse({
        type: "QTN",
        date: "2026-02-30",
        party: "A",
        items: [],
      }).success,
    ).toBe(false);
  });
});
