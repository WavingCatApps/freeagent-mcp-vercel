/**
 * Shared tool registration for FreeAgent MCP Server
 *
 * Defines all tool configurations and registers them on an McpServer instance.
 * Used by both api/index.ts (Vercel/HTTP) and src/index.ts (stdio).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ListPromptsRequestSchema,
  type ElicitRequestFormParams,
  type ElicitResult,
} from "@modelcontextprotocol/sdk/types.js";
import { FreeAgentApiClient, formatErrorForLLM } from "../services/api-client.js";
import { shapeToInputJsonSchema } from "./json-schema.js";
import { listContacts, getContact, createContact } from "./contacts.js";
import { listInvoices, getInvoice, createInvoice } from "./invoices.js";
import { invoiceFromTimeslips } from "./invoice-from-timeslips.js";
import { transitionInvoice } from "./transition-invoice.js";
import { listEstimates, getEstimate, createEstimate, transitionEstimate } from "./estimates.js";
import { listRecurringInvoices, getRecurringInvoice } from "./recurring-invoices.js";
import { listPriceListItems, getPriceListItem, createPriceListItem } from "./price-list-items.js";
import { listExpenses, getExpense, createExpense, updateExpense } from "./expenses.js";
import { logExpense } from "./log-expense.js";
import { prepareAttachmentUploadTool } from "./prepare-attachment-upload.js";
import { listBills, getBill, createBill } from "./bills.js";
import { listTimeslips, getTimeslip, createTimeslip, updateTimeslip } from "./timeslips.js";
import { listBankAccounts, getBankAccount, listBankTransactions, getBankTransaction } from "./bank-accounts.js";
import {
  listBankTransactionExplanations,
  getBankTransactionExplanation,
  createBankTransactionExplanation,
  updateBankTransactionExplanation,
  listBankTransactionExplanationAttachments
} from "./bank-transactions.js";
import { reconcileBankTransaction } from "./reconcile.js";
import { listProjects, getProject, createProject } from "./projects.js";
import { listTasks, getTask, createTask } from "./tasks.js";
import { listCategories, getCategory } from "./categories.js";
import { getCompany, listUsers } from "./company.js";
import {
  ListContactsInputSchema, GetContactInputSchema, CreateContactInputSchema,
  ListInvoicesInputSchema, GetInvoiceInputSchema, CreateInvoiceInputSchema, InvoiceFromTimeslipsInputSchema, TransitionInvoiceInputSchema,
  ListEstimatesInputSchema, GetEstimateInputSchema, CreateEstimateInputSchema, TransitionEstimateInputSchema,
  ListRecurringInvoicesInputSchema, GetRecurringInvoiceInputSchema,
  ListPriceListItemsInputSchema, GetPriceListItemInputSchema, CreatePriceListItemInputSchema,
  ListExpensesInputSchema, GetExpenseInputSchema, CreateExpenseInputSchema, UpdateExpenseInputSchema, LogExpenseInputSchema,
  PrepareAttachmentUploadInputSchema,
  ListBillsInputSchema, GetBillInputSchema, CreateBillInputSchema,
  ListTimeslipsInputSchema, GetTimeslipInputSchema, CreateTimeslipInputSchema, UpdateTimeslipInputSchema,
  ListBankAccountsInputSchema, GetBankAccountInputSchema, ListBankTransactionsInputSchema, GetBankTransactionInputSchema,
  ListBankTransactionExplanationsInputSchema, GetBankTransactionExplanationInputSchema,
  ListBankTransactionExplanationAttachmentsInputSchema,
  CreateBankTransactionExplanationInputSchema, UpdateBankTransactionExplanationInputSchema,
  ReconcileBankTransactionInputSchema,
  ListProjectsInputSchema, GetProjectInputSchema, CreateProjectInputSchema,
  ListTasksInputSchema, GetTaskInputSchema, CreateTaskInputSchema,
  ListCategoriesInputSchema, GetCategoryInputSchema,
  GetCompanyInputSchema, ListUsersInputSchema,
  SearchToolsInputSchema, CallToolInputSchema,
} from "../schemas/index.js";
import { searchTools, callTool } from "./tool-search.js";
import { gapToolDefinitions } from "./gap-tools.js";
import {
  accessDeniedMessage,
  isToolAllowed,
  resolveAccessMode,
  visibleToolDefinitions,
} from "./access-policy.js";
import { ensureHumanConfirmation } from "./confirm-action.js";

export interface ToolContext {
  clientSupportsElicitation: boolean;
  elicit: (params: ElicitRequestFormParams) => Promise<ElicitResult>;
}

export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: any;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  handler: (apiClient: FreeAgentApiClient, params: any, ctx: ToolContext) => Promise<string>;
}

/**
 * All tool definitions for the FreeAgent MCP server.
 * Single source of truth used by both Vercel and stdio entry points.
 */
export const toolDefinitions: ToolDefinition[] = [
  // Contact Management
  {
    name: "freeagent_list_contacts",
    title: "List FreeAgent Contacts",
    description:
      "List contacts (read-only). Pass updated_since or days_back for change-detection polls; JSON includes watch.suggested_next_updated_since.",
    inputSchema: ListContactsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listContacts,
  },
  {
    name: "freeagent_get_contact",
    title: "Get FreeAgent Contact Details",
    description: "Retrieve detailed information about a specific contact by ID.",
    inputSchema: GetContactInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getContact,
  },
  {
    name: "freeagent_create_contact",
    title: "Create FreeAgent Contact",
    description: "Create a new contact in FreeAgent.",
    inputSchema: CreateContactInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createContact,
  },

  // Invoice Management
  {
    name: "freeagent_list_invoices",
    title: "List FreeAgent Invoices",
    description:
      "List invoices (read-only). Pass updated_since or days_back for change-detection polls; defaults to newest-first when those filters are set.",
    inputSchema: ListInvoicesInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listInvoices,
  },
  {
    name: "freeagent_get_invoice",
    title: "Get FreeAgent Invoice Details",
    description: "Retrieve detailed information about a specific invoice.",
    inputSchema: GetInvoiceInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getInvoice,
  },
  {
    name: "freeagent_create_invoice",
    title: "Create FreeAgent Invoice",
    description: "Create a new invoice in FreeAgent.",
    inputSchema: CreateInvoiceInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createInvoice,
  },
  {
    name: "freeagent_transition_invoice",
    title: "Transition FreeAgent Invoice",
    description:
      "Move a FreeAgent invoice between lifecycle states: mark as sent, cancelled, draft, scheduled, or convert to a credit note. Use after freeagent_invoice_from_timeslips or freeagent_create_invoice to take a draft through to sent.",
    inputSchema: TransitionInvoiceInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: transitionInvoice,
  },
  // Estimate Management
  {
    name: "freeagent_list_estimates",
    title: "List FreeAgent Estimates",
    description:
      "List estimates/quotes (read-only). Pass updated_since or days_back for change-detection polls; defaults to newest-first when those filters are set.",
    inputSchema: ListEstimatesInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listEstimates,
  },
  {
    name: "freeagent_get_estimate",
    title: "Get FreeAgent Estimate",
    description: "Retrieve detailed information about a specific estimate by ID.",
    inputSchema: GetEstimateInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getEstimate,
  },
  {
    name: "freeagent_create_estimate",
    title: "Create FreeAgent Estimate",
    description: "Draft a new estimate (quote) for a contact.",
    inputSchema: CreateEstimateInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createEstimate,
  },
  {
    name: "freeagent_transition_estimate",
    title: "Transition FreeAgent Estimate",
    description: "Move an estimate through its lifecycle: mark as sent, approved, rejected, cancelled, back to draft, or convert to an invoice.",
    inputSchema: TransitionEstimateInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: transitionEstimate,
  },

  // Recurring Invoices (read-only)
  {
    name: "freeagent_list_recurring_invoices",
    title: "List FreeAgent Recurring Invoices",
    description: "List recurring invoice templates with filtering and pagination.",
    inputSchema: ListRecurringInvoicesInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listRecurringInvoices,
  },
  {
    name: "freeagent_get_recurring_invoice",
    title: "Get FreeAgent Recurring Invoice",
    description: "Retrieve a specific recurring invoice template by ID.",
    inputSchema: GetRecurringInvoiceInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getRecurringInvoice,
  },

  // Price List Items
  {
    name: "freeagent_list_price_list_items",
    title: "List FreeAgent Price List Items",
    description: "List price list (catalog) items available to use as invoice/estimate line items.",
    inputSchema: ListPriceListItemsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listPriceListItems,
  },
  {
    name: "freeagent_get_price_list_item",
    title: "Get FreeAgent Price List Item",
    description: "Retrieve a specific price list item by ID.",
    inputSchema: GetPriceListItemInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getPriceListItem,
  },
  {
    name: "freeagent_create_price_list_item",
    title: "Create FreeAgent Price List Item",
    description: "Create a new catalog item that can be reused on invoices and estimates.",
    inputSchema: CreatePriceListItemInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createPriceListItem,
  },

  {
    name: "freeagent_invoice_from_timeslips",
    title: "Draft FreeAgent Invoice From Timeslips",
    description:
      "Draft an invoice from a contact's unbilled timeslips in one call. Resolves the contact by name/ID/URL, finds active projects, collects unbilled timeslips in the given date range (defaults: first day of previous month → today), groups by task using the task or project billing rate, and posts a draft invoice. Note: the timeslips themselves are not auto-linked to the invoice.",
    inputSchema: InvoiceFromTimeslipsInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: invoiceFromTimeslips,
  },

  // Expense Management
  {
    name: "freeagent_list_expenses",
    title: "List FreeAgent Expenses",
    description:
      "List expenses (read-only). Pass updated_since or days_back for change-detection polls suitable for event-based MCP watches; each row includes updated_at.",
    inputSchema: ListExpensesInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listExpenses,
  },
  {
    name: "freeagent_get_expense",
    title: "Get FreeAgent Expense Details",
    description: "Retrieve detailed information about a specific expense by ID.",
    inputSchema: GetExpenseInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getExpense,
  },
  {
    name: "freeagent_create_expense",
    title: "Create FreeAgent Expense",
    description:
      "Create an expense or mileage claim. Prefer positive `amount` + `kind` ('expense'|'refund') over raw `gross_value` — the tool applies FreeAgent's sign. Category accepts name, nominal code, or URL; user accepts email/ID/URL and defaults to the sole account user. dated_on defaults to today. Supports receipt attachments, mileage, and recurring expenses.",
    inputSchema: CreateExpenseInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createExpense,
  },
  {
    name: "freeagent_update_expense",
    title: "Update FreeAgent Expense",
    description: "Update an existing expense in FreeAgent. Only provide the fields you want to change. Accepts an `attachment` to add a receipt to an existing expense.",
    inputSchema: UpdateExpenseInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: updateExpense,
  },
  {
    name: "freeagent_prepare_attachment_upload",
    title: "Prepare FreeAgent Attachment Upload",
    description:
      "Start an out-of-band receipt upload for remote MCP. Returns a short-lived HTTPS PUT URL and upload_id. The host should PUT the raw file bytes (not base64), then pass upload_id on create/update expense or bank transaction explanation instead of attachment.data. Requires S3-compatible staging env vars; otherwise use inline base64.",
    inputSchema: PrepareAttachmentUploadInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: prepareAttachmentUploadTool,
  },
  // Bill Management
  {
    name: "freeagent_list_bills",
    title: "List FreeAgent Bills",
    description:
      "List supplier bills (read-only). Pass updated_since or days_back for change-detection polls; defaults to newest-first when those filters are set.",
    inputSchema: ListBillsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listBills,
  },
  {
    name: "freeagent_get_bill",
    title: "Get FreeAgent Bill Details",
    description: "Retrieve detailed information about a specific supplier bill by ID.",
    inputSchema: GetBillInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getBill,
  },
  {
    name: "freeagent_create_bill",
    title: "Create FreeAgent Bill",
    description:
      "Create a new supplier bill in FreeAgent. Bill items need total_value (gross) or total_value_ex_tax (net) — not unit price — and sales_tax_rate as a percentage (e.g. '20'). Optional attachment via path, upload_id, or data.",
    inputSchema: CreateBillInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createBill,
  },

  {
    name: "freeagent_log_expense",
    title: "Log FreeAgent Expense",
    description:
      "DEPRECATED — prefer freeagent_create_expense (same positive amount/kind, category resolve, sole-user default, plus receipts/mileage). Kept for compatibility; will be removed later. Still logs a regular expense from a POSITIVE amount + kind.",
    inputSchema: LogExpenseInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: logExpense,
  },

  // Timeslip Management
  {
    name: "freeagent_list_timeslips",
    title: "List FreeAgent Timeslips",
    description:
      "List timeslips (read-only). Pass updated_since or days_back for change-detection polls; each row includes updated_at.",
    inputSchema: ListTimeslipsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listTimeslips,
  },
  {
    name: "freeagent_get_timeslip",
    title: "Get FreeAgent Timeslip Details",
    description: "Retrieve detailed information about a specific timeslip by ID.",
    inputSchema: GetTimeslipInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getTimeslip,
  },
  {
    name: "freeagent_create_timeslip",
    title: "Create FreeAgent Timeslip",
    description: "Create a new timeslip (time tracking entry) in FreeAgent.",
    inputSchema: CreateTimeslipInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createTimeslip,
  },
  {
    name: "freeagent_update_timeslip",
    title: "Update FreeAgent Timeslip",
    description: "Update an existing timeslip. Supports setting `billed_on_invoice` to link the timeslip to an invoice, though FreeAgent may reject external writes to that field.",
    inputSchema: UpdateTimeslipInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: updateTimeslip,
  },

  // Bank Account Management
  {
    name: "freeagent_list_bank_accounts",
    title: "List FreeAgent Bank Accounts",
    description: "List all bank accounts in your FreeAgent account.",
    inputSchema: ListBankAccountsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listBankAccounts,
  },
  {
    name: "freeagent_get_bank_account",
    title: "Get FreeAgent Bank Account Details",
    description: "Retrieve detailed information about a specific bank account by ID.",
    inputSchema: GetBankAccountInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getBankAccount,
  },
  {
    name: "freeagent_list_bank_transactions",
    title: "List FreeAgent Bank Transactions",
    description:
      "List bank transactions (read-only). Pass updated_since or days_back for change-detection polls; omit bank_account with those filters to fan out across all accounts. Each row includes updated_at and bank_account.",
    inputSchema: ListBankTransactionsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listBankTransactions,
  },
  {
    name: "freeagent_get_bank_transaction",
    title: "Get FreeAgent Bank Transaction",
    description: "Get detailed information about a specific bank transaction including amount, description, and explanation status.",
    inputSchema: GetBankTransactionInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getBankTransaction,
  },

  // Bank Transaction Explanations
  {
    name: "freeagent_list_bank_transaction_explanations",
    title: "List FreeAgent Bank Transaction Explanations",
    description:
      "List bank transaction explanations (read-only, suitable for event-based MCP watches). Pass updated_since (full ISO timestamp, e.g. 2026-12-02T06:00:00Z) or days_back to return only new/edited rows without drifting. Omit bank_account to fan out across every account (FreeAgent requires bank_account; failures on one account are soft-failed and reported in account_errors). Results default to newest-first when change filters are set. Each row includes updated_at, receipt_reference (empty string if none), bank_account, has_attachment, and attachment URLs. Set include_bank_transaction=true to also hydrate bank_transaction_description. For file names/sizes use freeagent_list_bank_transaction_explanation_attachments or freeagent_get_bank_transaction_explanation.",
    inputSchema: ListBankTransactionExplanationsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listBankTransactionExplanations,
  },
  {
    name: "freeagent_get_bank_transaction_explanation",
    title: "Get FreeAgent Bank Transaction Explanation",
    description:
      "Get detailed information about a specific bank transaction explanation including categorization, tax info, linked entities, and attachment metadata (file name, size, type).",
    inputSchema: GetBankTransactionExplanationInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getBankTransactionExplanation,
  },
  {
    name: "freeagent_list_bank_transaction_explanation_attachments",
    title: "List FreeAgent Bank Transaction Explanation Attachments",
    description:
      "List all file attachments on a bank transaction explanation (up to 50), with file name, size, and content type. Use after list_explanations shows has_attachment when you need metadata without the full explanation.",
    inputSchema: ListBankTransactionExplanationAttachmentsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listBankTransactionExplanationAttachments,
  },
  {
    name: "freeagent_create_bank_transaction_explanation",
    title: "Explain FreeAgent Bank Transaction",
    description:
      "Create an explanation for a bank transaction by linking it to invoices, bills, or categories. Optional `attachment` or `attachments` (up to 10) are uploaded via the Explanation Attachments API after create.",
    inputSchema: CreateBankTransactionExplanationInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createBankTransactionExplanation,
  },
  {
    name: "freeagent_update_bank_transaction_explanation",
    title: "Update FreeAgent Bank Transaction Explanation",
    description:
      "Update an existing bank transaction explanation. Only provide the fields you want to change. Pass `attachment` or `attachments` (up to 10) to ADD receipts (does not replace existing ones; max 50). Usual path for bank-feed transactions that arrive pre-explained by guess rules.",
    inputSchema: UpdateBankTransactionExplanationInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: updateBankTransactionExplanation,
  },
  {
    name: "freeagent_reconcile_bank_transaction",
    title: "Reconcile FreeAgent Bank Transaction",
    description:
      "Explain a bank transaction in one call. Accepts a human-friendly hint (category name like 'Travel', nominal code like '285', or invoice reference like 'INV-001') and resolves it to the correct FreeAgent URL server-side. Auto-fills date and amount from the transaction, so you do not need to call get_bank_transaction or list_categories first. Provide exactly one of `category` or `paid_invoice`.",
    inputSchema: ReconcileBankTransactionInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: reconcileBankTransaction,
  },

  // Project Management
  {
    name: "freeagent_list_projects",
    title: "List FreeAgent Projects",
    description: "List all projects in your FreeAgent account with filtering and pagination.",
    inputSchema: ListProjectsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listProjects,
  },
  {
    name: "freeagent_get_project",
    title: "Get FreeAgent Project Details",
    description: "Retrieve detailed information about a specific project by ID.",
    inputSchema: GetProjectInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getProject,
  },
  {
    name: "freeagent_create_project",
    title: "Create FreeAgent Project",
    description: "Create a new project in FreeAgent.",
    inputSchema: CreateProjectInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createProject,
  },

  // Task Management
  {
    name: "freeagent_list_tasks",
    title: "List FreeAgent Tasks",
    description:
      "List tasks (read-only). Pass updated_since or days_back for change-detection polls; JSON includes watch.suggested_next_updated_since.",
    inputSchema: ListTasksInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listTasks,
  },
  {
    name: "freeagent_get_task",
    title: "Get FreeAgent Task Details",
    description: "Retrieve detailed information about a specific task by ID.",
    inputSchema: GetTaskInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getTask,
  },
  {
    name: "freeagent_create_task",
    title: "Create FreeAgent Task",
    description: "Create a new task within a project in FreeAgent.",
    inputSchema: CreateTaskInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: createTask,
  },

  // Category Management
  {
    name: "freeagent_list_categories",
    title: "List FreeAgent Categories",
    description: "List all categories in your FreeAgent account for expenses, invoices, and transactions.",
    inputSchema: ListCategoriesInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listCategories,
  },
  {
    name: "freeagent_get_category",
    title: "Get FreeAgent Category Details",
    description: "Retrieve detailed information about a specific category by nominal code.",
    inputSchema: GetCategoryInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getCategory,
  },

  // Company & Users
  {
    name: "freeagent_get_company",
    title: "Get FreeAgent Company Information",
    description: "Retrieve information about your FreeAgent company account.",
    inputSchema: GetCompanyInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: getCompany,
  },
  {
    name: "freeagent_list_users",
    title: "List FreeAgent Users",
    description: "List all users in your FreeAgent account.",
    inputSchema: ListUsersInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    handler: listUsers,
  },
  ...gapToolDefinitions,
];

/**
 * Meta-tool definitions used when FREEAGENT_TOOL_SEARCH=true.
 * These are the only tools exposed over tools/list in tool-search mode; the
 * full catalog above is reachable through freeagent_call_tool.
 */
export const toolSearchMetaDefinitions: ToolDefinition[] = [
  {
    name: "freeagent_search_tools",
    title: "Search FreeAgent Tool Catalog",
    description:
      "Search the FreeAgent tool catalog and return JSONSchema definitions for matching tools. Use this to discover which tool to call before invoking freeagent_call_tool. Supports 'select:name1,name2' for direct name lookup, '+required optional' to require specific keywords, or plain keywords for a ranked search.",
    inputSchema: SearchToolsInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: (_apiClient, params) => searchTools(visibleToolDefinitions(toolDefinitions), params),
  },
  {
    name: "freeagent_call_tool",
    title: "Call FreeAgent Tool By Name",
    description:
      "Invoke a FreeAgent catalog tool by name with the given arguments. Pair with freeagent_search_tools to discover tool names and input schemas — this meta-tool validates arguments against the target tool's Zod schema before dispatching.",
    inputSchema: CallToolInputSchema.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    handler: (apiClient, params, ctx) => callTool(toolDefinitions, apiClient, params, ctx),
  },
];

/** Meta-tools with access-mode-aware annotations for tools/list. */
export function getToolSearchMetaDefinitions(): ToolDefinition[] {
  const readOnly = resolveAccessMode() === "read";
  return toolSearchMetaDefinitions.map((tool) =>
    tool.name === "freeagent_call_tool"
      ? {
          ...tool,
          annotations: {
            ...tool.annotations,
            readOnlyHint: readOnly,
            destructiveHint: false,
          },
        }
      : tool
  );
}

/**
 * Whether tool-search mode is enabled. When true, only the two meta-tools are
 * registered over MCP; the full catalog is reached through freeagent_call_tool.
 *
 * Opt-in only: `FREEAGENT_TOOL_SEARCH` must be "true" or "1". Any other value
 * (including unset) exposes the full catalog. The tools/list JSON Schema path
 * is solid enough that Vercel no longer needs the meta-tool workaround by
 * default; keep this for clients that want a smaller tools/list footprint.
 */
export function isToolSearchMode(): boolean {
  const raw = process.env.FREEAGENT_TOOL_SEARCH;
  return raw === "true" || raw === "1";
}

/**
 * Register FreeAgent tools on an McpServer instance.
 *
 * In default mode, registers every catalog tool directly. When
 * FREEAGENT_TOOL_SEARCH=true/1, registers only the two meta-tools
 * freeagent_search_tools and freeagent_call_tool (smaller tools/list).
 *
 * @param server - The McpServer to register tools on
 * @param apiClient - The FreeAgent API client to use for API calls
 */
export function registerAllTools(server: McpServer, apiClient: FreeAgentApiClient): void {
  const ctx: ToolContext = {
    get clientSupportsElicitation(): boolean {
      return Boolean(server.server.getClientCapabilities()?.elicitation);
    },
    elicit: (params) => server.server.elicitInput(params),
  };

  const tools = isToolSearchMode()
    ? getToolSearchMetaDefinitions()
    : visibleToolDefinitions(toolDefinitions);

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: tool.annotations,
      },
      async (params: any) => {
        try {
          const result = await dispatchTool(tool, apiClient, params, ctx);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error) {
          return { isError: true, content: [{ type: "text" as const, text: formatErrorForLLM(error as Error) }] };
        }
      }
    );
  }

  // Replace the SDK's tools/list schema converter with one that uses our Zod
  // instance. On Vercel the SDK zod/v4-mini compat path has been observed to
  // throw TypeError: Cannot read properties of undefined (reading 'push')
  // during tools/list (-32603), which leaves Inspector/Cursor with no tools.
  installSafeToolsListHandler(server, tools);
  installEmptyCatalogHandlers(server);
}

/**
 * Override tools/list so inputSchema conversion never goes through the MCP
 * SDK's toJsonSchemaCompat path (zod/v4-mini), which can throw under the
 * Vercel Node bundler even when the same schemas convert fine locally.
 */
/**
 * Shared dispatch: access-mode check, human confirmation, then the handler.
 * Used by both direct registration and (via callTool) tool-search mode.
 */
export async function dispatchTool(
  tool: ToolDefinition,
  apiClient: FreeAgentApiClient,
  params: unknown,
  ctx: ToolContext
): Promise<string> {
  if (tool.name !== "freeagent_search_tools" && tool.name !== "freeagent_call_tool") {
    if (!isToolAllowed(tool)) {
      throw new Error(accessDeniedMessage(tool.name));
    }
  }
  const confirmedParams = await ensureHumanConfirmation(tool, params, ctx);
  return tool.handler(apiClient, confirmedParams, ctx);
}

function installSafeToolsListHandler(server: McpServer, tools: ToolDefinition[]): void {
  server.server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: shapeToInputJsonSchema(tool.inputSchema),
      annotations: tool.annotations,
    })),
  }));
}

/**
 * Advertise empty resources/prompts lists. Without these handlers, Inspector
 * gets -32601 Method not found for resources/list and prompts/list, which
 * looks like a broken server even when tools work.
 */
function installEmptyCatalogHandlers(server: McpServer): void {
  server.server.registerCapabilities({
    resources: {},
    prompts: {},
  });
  server.server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [],
  }));
  server.server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [],
  }));
}
