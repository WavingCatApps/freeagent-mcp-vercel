/**
 * Bank Account Tools
 *
 * Tools for listing and viewing bank accounts.
 */

import type { FreeAgentApiClient } from "../services/api-client.js";
import type { FreeAgentBankAccount, FreeAgentBankTransaction } from "../types.js";
import type {
  ListBankAccountsInput,
  GetBankAccountInput,
  ListBankTransactionsInput,
  GetBankTransactionInput,
  CreateBankAccountInput,
  UpdateBankAccountInput,
  DeleteBankAccountInput,
  UploadBankStatementInput
} from "../schemas/index.js";
import { formatResponse, createPaginationMetadata, extractIdFromUrl } from "../services/formatter.js";
import { shapeNestedBankTransactionExplanation } from "../services/explanation-attachments.js";
import {
  resolveListSort,
  resolveUpdatedSince,
  sortByListOption
} from "../services/change-detection.js";
import { resourcePath } from "../utils/resource-path.js";

/**
 * List all bank accounts
 */
export async function listBankAccounts(
  client: FreeAgentApiClient,
  params: ListBankAccountsInput
): Promise<string> {
  const { response_format } = params;

  const response = await client.get<{ bank_accounts: FreeAgentBankAccount[] }>("/bank_accounts");
  const bankAccounts = response.data.bank_accounts || [];

  // Format response
  return formatResponse(
    { bank_accounts: bankAccounts },
    response_format,
    () => {
      const lines: string[] = ["# FreeAgent Bank Accounts", ""];

      if (bankAccounts.length === 0) {
        lines.push("No bank accounts found.");
        return lines.join("\n");
      }

      for (const account of bankAccounts) {
        const id = extractIdFromUrl(account.url);
        const name = account.name || 'Unnamed Account';
        const type = account.type || 'Unknown';
        const currency = account.currency || 'GBP';
        const balance = account.current_balance
          ? `${currency} ${account.current_balance}`
          : 'N/A';
        const status = account.is_active ? '✓ Active' : '✗ Inactive';

        lines.push(`## ${name} (ID: ${id})`);
        lines.push(`- **Type**: ${type}`);
        lines.push(`- **Currency**: ${currency}`);
        lines.push(`- **Balance**: ${balance}`);
        lines.push(`- **Status**: ${status}`);
        if (account.bank_name) {
          lines.push(`- **Bank**: ${account.bank_name}`);
        }
        if (account.account_number) {
          lines.push(`- **Account Number**: ${account.account_number}`);
        }
        lines.push("");
      }

      return lines.join("\n");
    }
  );
}

/**
 * Get detailed information about a specific bank account
 */
export async function getBankAccount(
  client: FreeAgentApiClient,
  params: GetBankAccountInput
): Promise<string> {
  const { bank_account_id, response_format } = params;
  const accountUrl = bank_account_id.startsWith('http')
    ? bank_account_id
    : `/bank_accounts/${bank_account_id}`;

  const response = await client.get<{ bank_account: FreeAgentBankAccount }>(accountUrl);
  const account = response.data.bank_account;

  // Format response
  return formatResponse(
    account,
    response_format,
    () => {
      const lines: string[] = ["# Bank Account Details", ""];

      lines.push(`- **Name**: ${account.name || 'N/A'}`);
      lines.push(`- **Type**: ${account.type || 'N/A'}`);
      lines.push(`- **Currency**: ${account.currency || 'GBP'}`);
      lines.push(`- **Current Balance**: ${account.currency || 'GBP'} ${account.current_balance || '0.00'}`);
      lines.push(`- **Status**: ${account.is_active ? 'Active' : 'Inactive'}`);

      if (account.bank_name) {
        lines.push(`- **Bank**: ${account.bank_name}`);
      }

      if (account.account_number) {
        lines.push(`- **Account Number**: ${account.account_number}`);
      }

      if (account.sort_code) {
        lines.push(`- **Sort Code**: ${account.sort_code}`);
      }

      if (account.iban) {
        lines.push(`- **IBAN**: ${account.iban}`);
      }

      if (account.bic) {
        lines.push(`- **BIC/SWIFT**: ${account.bic}`);
      }

      if (account.opening_balance !== undefined) {
        lines.push(`- **Opening Balance**: ${account.currency || 'GBP'} ${account.opening_balance}`);
      }

      lines.push("");
      lines.push(`- **Created**: ${account.created_at}`);
      lines.push(`- **Updated**: ${account.updated_at}`);

      return lines.join("\n");
    }
  );
}

/**
 * List bank transactions for a specific bank account.
 *
 * Pass `updated_since` (ISO) or `days_back` for change-detection polls.
 * Annotated read-only so MCP hosts can register event-based watches.
 */
export async function listBankTransactions(
  client: FreeAgentApiClient,
  params: ListBankTransactionsInput
): Promise<string> {
  const {
    bank_account,
    page,
    per_page,
    from_date,
    to_date,
    updated_since,
    days_back,
    view,
    sort,
    response_format
  } = params;

  const resolvedUpdatedSince = resolveUpdatedSince({ updated_since, days_back });
  const resolvedSort = resolveListSort(sort, Boolean(resolvedUpdatedSince));

  const queryParams: Record<string, string> = {
    bank_account: bank_account,
    page: page.toString(),
    per_page: per_page.toString()
  };

  if (from_date) queryParams.from_date = from_date;
  if (to_date) queryParams.to_date = to_date;
  if (resolvedUpdatedSince) queryParams.updated_since = resolvedUpdatedSince;
  if (view) queryParams.view = view;

  const response = await client.get<{ bank_transactions: FreeAgentBankTransaction[] }>(
    "/bank_transactions",
    queryParams
  );
  let transactions = response.data.bank_transactions || [];
  const pagination = client.parsePaginationHeaders(response.headers);
  transactions = sortByListOption(transactions, resolvedSort);

  return formatResponse(
    {
      transactions: transactions.map((txn: FreeAgentBankTransaction) => ({
        url: txn.url,
        dated_on: txn.dated_on,
        description: txn.description,
        amount: txn.amount,
        unexplained_amount: txn.unexplained_amount,
        is_manual: txn.is_manual,
        bank_account: txn.bank_account,
        created_at: txn.created_at,
        updated_at: txn.updated_at,
        bank_transaction_explanations: (txn.bank_transaction_explanations || []).map(
          shapeNestedBankTransactionExplanation
        )
      })),
      filters: {
        bank_account,
        from_date: from_date ?? null,
        to_date: to_date ?? null,
        updated_since: resolvedUpdatedSince ?? null,
        view: view ?? null,
        sort: resolvedSort ?? null
      },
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
      const lines: string[] = ["# Bank Transactions", ""];

      if (resolvedUpdatedSince) {
        lines.push(`Updated since: ${resolvedUpdatedSince}`);
        lines.push("");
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

      if (transactions.length === 0) {
        lines.push("No transactions found matching the criteria.");
        return lines.join("\n");
      }

      for (const txn of transactions) {
        const id = extractIdFromUrl(txn.url);
        const amount = parseFloat(txn.amount || txn.gross_value || "0");
        const amountStr = amount >= 0 ? `+${amount}` : `${amount}`;
        const desc = txn.description || "No description";
        const unexplained = parseFloat(txn.unexplained_amount || "0");
        const status = unexplained !== 0 ? " ⚠️ UNEXPLAINED" : " ✓ Explained";
        const manual = txn.is_manual ? " [MANUAL]" : "";
        const explanations = txn.bank_transaction_explanations || [];
        const explanationCount =
          explanations.length > 0
            ? ` (${explanations.length} explanation${explanations.length > 1 ? "s" : ""})`
            : "";
        const shaped = explanations.map(shapeNestedBankTransactionExplanation);
        const withReceipts = shaped.filter((e) => e.has_attachment).length;

        lines.push(`## ${txn.dated_on} - ${amountStr}${status}${explanationCount} (ID: ${id})`);
        lines.push(`${desc}${manual}`);
        if (txn.updated_at) lines.push(`Updated: ${txn.updated_at}`);
        if (unexplained !== 0) {
          lines.push(`*Unexplained amount: ${unexplained}*`);
        }
        if (shaped.length > 0) {
          const urls = shaped.map((e) => String(e.url ?? "")).filter(Boolean);
          lines.push(`Explanations: ${urls.join(", ")}`);
          if (withReceipts > 0) {
            lines.push(`Receipts: ${withReceipts} explanation(s) have attachment(s)`);
          }
        }
        lines.push("");
      }

      return lines.join("\n");
    }
  );
}

/**
 * Get detailed information about a specific bank transaction
 */
export async function getBankTransaction(
  client: FreeAgentApiClient,
  params: GetBankTransactionInput
): Promise<string> {
  const { bank_transaction_id, response_format } = params;
  const transactionUrl = bank_transaction_id.startsWith('http')
    ? bank_transaction_id
    : `/bank_transactions/${bank_transaction_id}`;

  const response = await client.get<{ bank_transaction: FreeAgentBankTransaction }>(transactionUrl);
  const txn = response.data.bank_transaction;
  const shapedExplanations = (txn.bank_transaction_explanations || []).map(
    shapeNestedBankTransactionExplanation
  );

  // Format response
  return formatResponse(
    {
      ...txn,
      bank_transaction_explanations: shapedExplanations
    },
    response_format,
    () => {
      const lines: string[] = ["# Bank Transaction Details", ""];

      const amount = parseFloat(txn.amount || txn.gross_value || '0');
      const amountStr = amount >= 0 ? `+${amount}` : `${amount}`;
      const unexplained = parseFloat(txn.unexplained_amount || '0');
      const status = unexplained !== 0 ? '⚠️ UNEXPLAINED' : '✓ Explained';

      lines.push(`- **Date**: ${txn.dated_on}`);
      lines.push(`- **Amount**: ${amountStr}`);
      lines.push(`- **Description**: ${txn.description || 'N/A'}`);
      lines.push(`- **Status**: ${status}`);

      if (unexplained !== 0) {
        lines.push(`- **Unexplained Amount**: ${unexplained}`);
      }

      lines.push(`- **Manual Entry**: ${txn.is_manual ? 'Yes' : 'No'}`);
      lines.push(`- **Bank Account**: ${txn.bank_account}`);

      if (txn.uploaded_at) {
        lines.push(`- **Uploaded**: ${txn.uploaded_at}`);
      }

      if (shapedExplanations.length > 0) {
        lines.push("");
        lines.push(`**Explanations (${shapedExplanations.length}):**`);
        shapedExplanations.forEach((exp, index) => {
          const url = String(exp.url ?? "");
          const expId = url ? extractIdFromUrl(url) : "?";
          const receipt =
            exp.has_attachment
              ? ` [${exp.attachment_count ?? "?"} attachment(s)]`
              : " [no receipt]";
          lines.push(`  ${index + 1}. ID: ${expId}${receipt} — ${url}`);
        });
      }

      lines.push("");
      lines.push(`- **Created**: ${txn.created_at}`);
      lines.push(`- **Updated**: ${txn.updated_at}`);

      return lines.join("\n");
    }
  );
}


export async function createBankAccount(
  client: FreeAgentApiClient,
  params: CreateBankAccountInput
): Promise<string> {
  const response = await client.post<{ bank_account: FreeAgentBankAccount }>(
    "/bank_accounts",
    { bank_account: params }
  );
  const account = response.data.bank_account;
  return `✅ Bank account created ${extractIdFromUrl(account.url)}: ${account.name}\n**URL**: ${account.url}`;
}

export async function updateBankAccount(
  client: FreeAgentApiClient,
  params: UpdateBankAccountInput
): Promise<string> {
  const { bank_account_id, ...fields } = params;
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) body[k] = v;
  const response = await client.put<{ bank_account: FreeAgentBankAccount }>(
    resourcePath(bank_account_id, "bank_accounts"),
    { bank_account: body }
  );
  return `✅ Bank account updated ${extractIdFromUrl(response.data.bank_account.url)}`;
}

export async function deleteBankAccount(
  client: FreeAgentApiClient,
  params: DeleteBankAccountInput
): Promise<string> {
  await client.delete(resourcePath(params.bank_account_id, "bank_accounts"));
  return `✅ Bank account deleted: ${params.bank_account_id}`;
}

export async function uploadBankStatement(
  client: FreeAgentApiClient,
  params: UploadBankStatementInput
): Promise<string> {
  // FreeAgent accepts statement lines as JSON — not a binary file upload.
  const bankAccountUrl = params.bank_account.startsWith("http")
    ? params.bank_account
    : undefined;
  const payload = {
    bank_account: bankAccountUrl ?? resourcePath(params.bank_account, "bank_accounts"),
    statement: params.statement,
  };
  // FreeAgent endpoint for array upload
  const response = await client.post<Record<string, unknown>>("/bank_transactions/statement", payload);
  return `✅ Bank statement lines uploaded (${params.statement.length} transactions)\n\n\`\`\`json\n${JSON.stringify(response.data, null, 2)}\n\`\`\``;
}
