import { describe, it, expect } from "vitest";
import {
  normalizeBillSalesTaxRate,
  mapBillItemForApi,
  mapBillItemsForApi,
} from "./bill-items.js";

describe("normalizeBillSalesTaxRate", () => {
  it("converts fractions in (0, 1) to percentages", () => {
    expect(normalizeBillSalesTaxRate("0.20")).toBe("20");
    expect(normalizeBillSalesTaxRate("0.2")).toBe("20");
    expect(normalizeBillSalesTaxRate("0.05")).toBe("5");
    expect(normalizeBillSalesTaxRate("0.125")).toBe("12.5");
  });

  it("leaves percentage rates unchanged", () => {
    expect(normalizeBillSalesTaxRate("20")).toBe("20");
    expect(normalizeBillSalesTaxRate("20.0")).toBe("20.0");
    expect(normalizeBillSalesTaxRate("5")).toBe("5");
    expect(normalizeBillSalesTaxRate("0")).toBe("0");
  });
});

describe("mapBillItemForApi", () => {
  it("maps total_value and normalizes sales_tax_rate", () => {
    expect(
      mapBillItemForApi(
        {
          category: "https://api.freeagent.com/v2/categories/285",
          description: "Hosting",
          total_value: "120.00",
          quantity: "1",
          sales_tax_rate: "0.20",
        },
        { requireAmount: true }
      )
    ).toEqual({
      category: "https://api.freeagent.com/v2/categories/285",
      description: "Hosting",
      total_value: "120.00",
      quantity: "1",
      sales_tax_rate: "20",
    });
  });

  it("accepts total_value_ex_tax instead of total_value", () => {
    expect(
      mapBillItemForApi(
        {
          category: "285",
          total_value_ex_tax: "100.00",
          sales_tax_rate: "20",
        },
        { requireAmount: true }
      )
    ).toEqual({
      category: "285",
      total_value_ex_tax: "100.00",
      sales_tax_rate: "20",
    });
  });

  it("requires an amount on create", () => {
    expect(() =>
      mapBillItemForApi(
        { category: "285", description: "No amount" },
        { requireAmount: true }
      )
    ).toThrow(/total_value/);
  });

  it("includes url and _destroy for update payloads", () => {
    expect(
      mapBillItemForApi({
        url: "https://api.freeagent.com/v2/bill_items/9",
        _destroy: true,
      })
    ).toEqual({
      url: "https://api.freeagent.com/v2/bill_items/9",
      _destroy: 1,
    });
  });

  it("maps a batch of items", () => {
    const mapped = mapBillItemsForApi(
      [
        { category: "285", total_value: "10.00", sales_tax_rate: "0.20" },
        { url: "", category: "286", total_value_ex_tax: "50.00" },
      ],
      { requireAmount: true }
    );
    expect(mapped).toEqual([
      { category: "285", total_value: "10.00", sales_tax_rate: "20" },
      { url: "", category: "286", total_value_ex_tax: "50.00" },
    ]);
  });
});
