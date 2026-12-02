/**
 * DEPRECATED intent-bundle wrapper around createExpense.
 *
 * Prefer freeagent_create_expense, which now includes the same ergonomics
 * (positive amount + kind, category name/code resolve, sole-user default)
 * plus receipts, mileage, and recurring expenses.
 *
 * Kept callable for compatibility; removal planned after callers migrate.
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import type { LogExpenseInput } from "../schemas/index.js";
import { createExpense } from "./expenses.js";

const DEPRECATION_NOTICE =
  "⚠️ DEPRECATED: `freeagent_log_expense` — prefer `freeagent_create_expense` " +
  "(same positive `amount`/`kind`, category resolve, and sole-user default, plus receipts/mileage). " +
  "This tool will be removed in a future release.\n\n";

export async function logExpense(
  client: FreeAgentApiClient,
  params: LogExpenseInput
): Promise<string> {
  const result = await createExpense(client, {
    amount: params.amount,
    kind: params.kind,
    category: params.category,
    description: params.description,
    dated_on: params.dated_on,
    user: params.user,
    currency: params.currency,
    sales_tax_rate: params.sales_tax_rate,
    ec_status: params.ec_status,
    receipt_reference: params.receipt_reference,
    project: params.project,
  });
  return DEPRECATION_NOTICE + result;
}
