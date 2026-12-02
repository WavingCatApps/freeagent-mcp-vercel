/**
 * Expense Management Tools
 *
 * Tools for listing, viewing, and creating expenses (including mileage)
 * with support for file attachments.
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import type { FreeAgentExpense } from "../types.js";
import type {
  ListExpensesInput,
  GetExpenseInput,
  CreateExpenseInput,
  UpdateExpenseInput,
  DeleteExpenseInput,
  GetMileageSettingsInput
} from "../schemas/index.js";
import { formatResponse, createPaginationMetadata, extractIdFromUrl } from "../services/formatter.js";
import { buildAttachmentPayload } from "../services/attachment-payload.js";
import { cleanupStagedAttachment } from "../services/attachment-staging.js";
import {
  applyChangeDetectionQuery,
  buildWatchMeta,
  sortByListOption
} from "../services/change-detection.js";
import { resolveCategory, resolveUser } from "../services/resolvers.js";
import { resourcePath } from "../utils/resource-path.js";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Apply FreeAgent's sign convention from a positive amount + kind. */
export function amountToGrossValue(
  amount: string,
  kind: "expense" | "refund" = "expense"
): string {
  const num = parseFloat(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(
      `\`amount\` must be a positive decimal (got "${amount}"). Use \`kind: "refund"\` for money coming back in.`
    );
  }
  return kind === "expense" ? `-${num.toFixed(2)}` : num.toFixed(2);
}

/**
 * List expenses with optional filtering and pagination
 */
export async function listExpenses(
  client: FreeAgentApiClient,
  params: ListExpensesInput
): Promise<string> {
  const { page, per_page, view, from_date, to_date, response_format } = params;

  const queryParams: Record<string, string> = {
    page: page.toString(),
    per_page: per_page.toString()
  };

  if (view) queryParams.view = view;
  if (from_date) queryParams.from_date = from_date;
  if (to_date) queryParams.to_date = to_date;

  const { resolvedUpdatedSince, resolvedSort } = applyChangeDetectionQuery(queryParams, params);

  const response = await client.get<{ expenses: FreeAgentExpense[] }>(
    "/expenses",
    queryParams
  );
  let expenses = response.data.expenses || [];
  const pagination = client.parsePaginationHeaders(response.headers, {
    page,
    perPage: per_page,
    returnedCount: expenses.length
  });
  expenses = sortByListOption(expenses, resolvedSort);

  return formatResponse(
    {
      expenses,
      filters: {
        updated_since: resolvedUpdatedSince ?? null,
        sort: resolvedSort ?? null
      },
      watch: buildWatchMeta(expenses, resolvedUpdatedSince),
      pagination: {
        page,
        per_page,
        total_count: pagination.totalCount,
        has_more: pagination.hasMore,
        next_page: pagination.nextPage
      }
    },
    response_format,
    () => {
      const lines: string[] = ["# FreeAgent Expenses", ""];

      if (resolvedUpdatedSince) {
        lines.push(`Updated since: ${resolvedUpdatedSince}`, "");
      }

      if (pagination.totalCount !== undefined) {
        lines.push(
          createPaginationMetadata({
            page,
            perPage: per_page,
            totalCount: pagination.totalCount,
            hasMore: pagination.hasMore,
            nextPage: pagination.nextPage
          })
        );
        lines.push("");
      }

      if (expenses.length === 0) {
        lines.push("No expenses found matching the criteria.");
        return lines.join("\n");
      }

      for (const expense of expenses) {
        const id = extractIdFromUrl(expense.url);
        const amount = `${expense.currency || 'GBP'} ${expense.gross_value}`;
        const desc = expense.description || 'No description';
        const attachmentCount = expense.attachment_count ?? 0;
        const attachments = attachmentCount > 0
          ? ` (${attachmentCount} attachment${attachmentCount > 1 ? 's' : ''})`
          : '';
        const mileage = expense.miles || expense.mileage
          ? ` | ${expense.miles || expense.mileage} miles (${expense.vehicle_type}${expense.engine_type ? `, ${expense.engine_type}` : ''})`
          : '';

        lines.push(`## ${expense.dated_on} - ${amount} (ID: ${id})`);
        lines.push(`${desc}${mileage}${attachments}`);

        // Add tax details if present
        const taxDetails: string[] = [];
        if (expense.sales_tax_value) {
          taxDetails.push(`Tax: ${expense.currency || 'GBP'} ${expense.sales_tax_value}`);
        }
        if (expense.sales_tax_status) {
          taxDetails.push(`Status: ${expense.sales_tax_status}`);
        }
        if (expense.sales_tax_rate) {
          taxDetails.push(`Rate: ${parseFloat(expense.sales_tax_rate) * 100}%`);
        }
        if (taxDetails.length > 0) {
          lines.push(`**Tax**: ${taxDetails.join(' | ')}`);
        }

        // Add rebilling info if present
        if (expense.rebill_type) {
          const rebillInfo = `**Rebilling**: ${expense.rebill_type}`;
          lines.push(expense.rebilled_on_invoice
            ? `${rebillInfo} (invoiced: ${expense.rebilled_on_invoice})`
            : rebillInfo);
        }

        // Add receipt reference if present
        if (expense.receipt_reference) {
          lines.push(`**Receipt**: ${expense.receipt_reference}`);
        }

        lines.push("");
      }

      return lines.join("\n");
    }
  );
}

/**
 * Get detailed information about a specific expense
 */
export async function getExpense(
  client: FreeAgentApiClient,
  params: GetExpenseInput
): Promise<string> {
  const { expense_id, response_format } = params;
  const expenseUrl = expense_id.startsWith('http')
    ? expense_id
    : `/expenses/${expense_id}`;

  const response = await client.get<{ expense: FreeAgentExpense }>(expenseUrl);
  const expense = response.data.expense;

  // Format response
  return formatResponse(
    expense,
    response_format,
    () => {
      const isMileage = expense.miles !== null && expense.miles !== undefined;
      const title = isMileage ? "Mileage Expense Details" : "Expense Details";
      const lines: string[] = [`# ${title}`, ""];

      lines.push(`- **Date**: ${expense.dated_on}`);
      lines.push(`- **Amount**: ${expense.currency || 'GBP'} ${expense.gross_value}`);
      lines.push(`- **Description**: ${expense.description || 'N/A'}`);
      lines.push(`- **User**: ${expense.user}`);
      lines.push(`- **Category**: ${expense.category}`);
      lines.push(`- **EC Status**: ${expense.ec_status || 'N/A'}`);

      if (isMileage) {
        lines.push(`- **Miles**: ${expense.miles}`);
        lines.push(`- **Vehicle Type**: ${expense.vehicle_type || 'N/A'}`);
        if (expense.initial_mileage) {
          lines.push(`- **Initial Mileage**: ${expense.initial_mileage}`);
        }
      }

      if (expense.project) {
        lines.push(`- **Project**: ${expense.project}`);
      }

      if (expense.sales_tax_rate) {
        lines.push(`- **Sales Tax Rate**: ${parseFloat(expense.sales_tax_rate) * 100}%`);
      }

      if (expense.attachment_count && expense.attachment_count > 0) {
        lines.push(`- **Attachments**: ${expense.attachment_count} file(s)`);
      }

      lines.push("");
      lines.push(`- **Created**: ${expense.created_at}`);
      lines.push(`- **Updated**: ${expense.updated_at}`);

      return lines.join("\n");
    }
  );
}

/**
 * Create a new expense (including mileage expenses).
 *
 * Absorbs the former log_expense ergonomics: positive `amount` + `kind`,
 * category name/code resolution, optional user (defaults to sole account user),
 * and dated_on defaulting to today.
 */
export async function createExpense(
  client: FreeAgentApiClient,
  params: CreateExpenseInput
): Promise<string> {
  const isMileage = params.miles !== undefined;
  const datedOn = params.dated_on ?? todayIso();

  // Runtime checks (MCP registerTool validates the raw shape; superRefine may not run).
  if (params.amount !== undefined && params.gross_value !== undefined) {
    throw new Error("Provide `amount` (with optional `kind`) or `gross_value`, not both.");
  }
  if (params.kind !== undefined && params.amount === undefined) {
    throw new Error("`kind` is only valid with `amount`. Omit `kind` when using `gross_value`.");
  }
  if (!isMileage && params.amount === undefined && params.gross_value === undefined) {
    throw new Error(
      "Provide `amount` (preferred) or `gross_value` for regular expenses. Mileage claims may omit both when `miles` is set."
    );
  }

  let grossValue = params.gross_value;
  if (params.amount !== undefined) {
    // Validate amount before any FreeAgent lookups so bad input fails fast.
    grossValue = amountToGrossValue(params.amount, params.kind ?? "expense");
  }

  const [categoryUrl, userUrl] = await Promise.all([
    resolveCategory(client, params.category),
    resolveUser(client, params.user),
  ]);

  // Build expense payload
  const expensePayload: Record<string, unknown> = {
    user: userUrl,
    category: categoryUrl,
    dated_on: datedOn,
    ec_status: params.ec_status || "UK/Non-EC"
  };

  // Add optional fields
  if (params.description) expensePayload.description = params.description;
  if (grossValue !== undefined) expensePayload.gross_value = grossValue;
  if (params.sales_tax_rate) expensePayload.sales_tax_rate = params.sales_tax_rate;
  if (params.manual_sales_tax_amount) {
    expensePayload.manual_sales_tax_amount = params.manual_sales_tax_amount;
  }
  if (params.currency) expensePayload.currency = params.currency;
  if (params.project) expensePayload.project = params.project;
  if (params.receipt_reference) expensePayload.receipt_reference = params.receipt_reference;

  // Recurring expense fields
  if (params.recurring) expensePayload.recurring = params.recurring;
  if (params.next_recurs_on) expensePayload.next_recurs_on = params.next_recurs_on;
  if (params.recurring_end_date) expensePayload.recurring_end_date = params.recurring_end_date;

  // Mileage-specific fields
  if (isMileage) {
    expensePayload.mileage = params.miles; // API field is "mileage"
    if (params.mileage_vehicle_type) {
      expensePayload.vehicle_type = params.mileage_vehicle_type; // API field is "vehicle_type"
    }
    if (params.initial_mileage) {
      expensePayload.initial_mileage = params.initial_mileage;
    }
    if (params.mileage_type) {
      expensePayload.mileage_type = params.mileage_type;
    }
    if (params.engine_type) {
      expensePayload.engine_type = params.engine_type;
    }
    if (params.engine_size) {
      expensePayload.engine_size = params.engine_size;
    }
    if (params.reclaim_mileage !== undefined) {
      expensePayload.reclaim_mileage = params.reclaim_mileage;
    }
  }

  // Add attachment if provided (inline base64 or staged upload_id)
  if (params.attachment) {
    expensePayload.attachment = await buildAttachmentPayload(params.attachment);
  }

  const response = await client.post<{ expense: FreeAgentExpense }>("/expenses", { expense: expensePayload });
  await cleanupStagedAttachment(params.attachment?.upload_id);
  const expense = response.data.expense;
  const expenseId = extractIdFromUrl(expense.url);

  const type = isMileage ? "mileage expense" : "expense";
  const attachmentInfo = params.attachment
    ? ` with attachment (${params.attachment.file_name ?? params.attachment.path ?? params.attachment.upload_id ?? "file"})`
    : "";

  return `✅ Successfully created ${type}${attachmentInfo}\n\n` +
    `**Expense ID**: ${expenseId}\n` +
    `**Date**: ${expense.dated_on}\n` +
    `**Amount**: ${expense.currency || 'GBP'} ${expense.gross_value}\n` +
    (isMileage ? `**Miles**: ${expense.miles}\n` : '') +
    `**URL**: ${expense.url}`;
}

/**
 * Update an existing expense
 */
export async function updateExpense(
  client: FreeAgentApiClient,
  params: UpdateExpenseInput
): Promise<string> {
  const { expense_id, ...updateFields } = params;
  const expenseUrl = expense_id.startsWith('http')
    ? expense_id
    : `/expenses/${expense_id}`;

  // Build expense payload with only provided fields
  const expensePayload: Record<string, unknown> = {};

  // Add optional fields only if provided
  if (updateFields.user !== undefined) expensePayload.user = updateFields.user;
  if (updateFields.category !== undefined) expensePayload.category = updateFields.category;
  if (updateFields.dated_on !== undefined) expensePayload.dated_on = updateFields.dated_on;
  if (updateFields.description !== undefined) expensePayload.description = updateFields.description;
  if (updateFields.gross_value !== undefined) expensePayload.gross_value = updateFields.gross_value;
  if (updateFields.sales_tax_rate !== undefined) expensePayload.sales_tax_rate = updateFields.sales_tax_rate;
  if (updateFields.manual_sales_tax_amount !== undefined) {
    expensePayload.manual_sales_tax_amount = updateFields.manual_sales_tax_amount;
  }
  if (updateFields.currency !== undefined) expensePayload.currency = updateFields.currency;
  if (updateFields.ec_status !== undefined) expensePayload.ec_status = updateFields.ec_status;
  if (updateFields.project !== undefined) expensePayload.project = updateFields.project;
  if (updateFields.receipt_reference !== undefined) expensePayload.receipt_reference = updateFields.receipt_reference;

  // Recurring expense fields
  if (updateFields.recurring !== undefined) expensePayload.recurring = updateFields.recurring;
  if (updateFields.next_recurs_on !== undefined) expensePayload.next_recurs_on = updateFields.next_recurs_on;
  if (updateFields.recurring_end_date !== undefined) expensePayload.recurring_end_date = updateFields.recurring_end_date;

  // Mileage-specific fields
  if (updateFields.miles !== undefined) expensePayload.mileage = updateFields.miles; // API field is "mileage"
  if (updateFields.mileage_vehicle_type !== undefined) {
    expensePayload.vehicle_type = updateFields.mileage_vehicle_type; // API field is "vehicle_type"
  }
  if (updateFields.initial_mileage !== undefined) {
    expensePayload.initial_mileage = updateFields.initial_mileage;
  }
  if (updateFields.mileage_type !== undefined) {
    expensePayload.mileage_type = updateFields.mileage_type;
  }
  if (updateFields.engine_type !== undefined) {
    expensePayload.engine_type = updateFields.engine_type;
  }
  if (updateFields.engine_size !== undefined) {
    expensePayload.engine_size = updateFields.engine_size;
  }
  if (updateFields.reclaim_mileage !== undefined) {
    expensePayload.reclaim_mileage = updateFields.reclaim_mileage;
  }

  if (updateFields.attachment !== undefined) {
    expensePayload.attachment = await buildAttachmentPayload(updateFields.attachment);
  }

  const response = await client.put<{ expense: FreeAgentExpense }>(expenseUrl, { expense: expensePayload });
  await cleanupStagedAttachment(updateFields.attachment?.upload_id);
  const expense = response.data.expense;
  const expenseId = extractIdFromUrl(expense.url);

  const isMileage = expense.miles !== null && expense.miles !== undefined;
  const type = isMileage ? "mileage expense" : "expense";
  const attachmentInfo = updateFields.attachment
    ? ` with attachment (${updateFields.attachment.file_name ?? updateFields.attachment.path ?? updateFields.attachment.upload_id ?? "file"})`
    : "";

  return `✅ Successfully updated ${type}${attachmentInfo}\n\n` +
    `**Expense ID**: ${expenseId}\n` +
    `**Date**: ${expense.dated_on}\n` +
    `**Amount**: ${expense.currency || 'GBP'} ${expense.gross_value}\n` +
    (expense.description ? `**Description**: ${expense.description}\n` : '') +
    (isMileage ? `**Miles**: ${expense.miles}\n` : '') +
    `**URL**: ${expense.url}`;
}

export async function deleteExpense(
  client: FreeAgentApiClient,
  params: DeleteExpenseInput
): Promise<string> {
  await client.delete(resourcePath(params.expense_id, "expenses"));
  return `✅ Expense deleted: ${params.expense_id}`;
}

export async function getMileageSettings(
  client: FreeAgentApiClient,
  params: GetMileageSettingsInput
): Promise<string> {
  const response = await client.get<Record<string, unknown>>("/expenses/mileage_settings");
  return formatResponse(response.data, params.response_format, () =>
    `# Mileage Settings\n\n\`\`\`json\n${JSON.stringify(response.data, null, 2)}\n\`\`\``
  );
}
