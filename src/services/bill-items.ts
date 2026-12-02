/**
 * Map connector bill-item inputs onto FreeAgent's bill_items payload.
 *
 * FreeAgent bill items use total_value / total_value_ex_tax (not unit price)
 * and sales_tax_rate as a percentage (e.g. "20"), not a fraction ("0.20").
 */

export interface BillItemInput {
  url?: string;
  category?: string;
  description?: string;
  quantity?: string;
  sales_tax_rate?: string;
  total_value?: string;
  total_value_ex_tax?: string;
  _destroy?: boolean | number;
}

/**
 * FreeAgent expects sales_tax_rate as a percentage string (e.g. "20" or "20.0").
 * Callers often pass a fraction ("0.20"); convert values in (0, 1) to percent.
 */
export function normalizeBillSalesTaxRate(rate: string): string {
  const n = Number.parseFloat(rate);
  if (!Number.isFinite(n)) {
    return rate;
  }
  if (n > 0 && n < 1) {
    const pct = Number((n * 100).toFixed(4));
    return String(pct);
  }
  return rate;
}

/**
 * Build a FreeAgent bill_item object. For create, requires total_value or
 * total_value_ex_tax unless _destroy is set (update-only delete).
 */
export function mapBillItemForApi(
  item: BillItemInput,
  options: { requireAmount?: boolean } = {}
): Record<string, unknown> {
  const destroying = item._destroy === true || item._destroy === 1;
  if (
    options.requireAmount &&
    !destroying &&
    item.total_value === undefined &&
    item.total_value_ex_tax === undefined
  ) {
    throw new Error(
      "Each bill item requires total_value (gross/inc-tax) or total_value_ex_tax (net/ex-tax). " +
        "FreeAgent bill items do not accept a unit price field."
    );
  }

  const out: Record<string, unknown> = {};
  if (item.url !== undefined) out.url = item.url;
  if (item.category !== undefined) out.category = item.category;
  if (item.description !== undefined) out.description = item.description;
  if (item.quantity !== undefined) out.quantity = item.quantity;
  if (item.total_value !== undefined) out.total_value = item.total_value;
  if (item.total_value_ex_tax !== undefined) out.total_value_ex_tax = item.total_value_ex_tax;
  if (item.sales_tax_rate !== undefined) {
    out.sales_tax_rate = normalizeBillSalesTaxRate(item.sales_tax_rate);
  }
  if (destroying) {
    out._destroy = 1;
  }
  return out;
}

export function mapBillItemsForApi(
  items: BillItemInput[],
  options: { requireAmount?: boolean } = {}
): Record<string, unknown>[] {
  return items.map((item) => mapBillItemForApi(item, options));
}
