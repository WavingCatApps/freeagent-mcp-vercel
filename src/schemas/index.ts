/**
 * Zod Validation Schemas for FreeAgent MCP Tools
 */

import { z } from "zod";
import { ResponseFormat, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "../constants.js";
import { InvoiceEcStatusSchema } from "./gaps.js";

// Base pagination schema
export const PaginationSchema = z.object({
  page: z.number()
    .int()
    .min(1)
    .default(1)
    .describe("Page number for pagination (starts at 1)"),
  per_page: z.number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE)
    .describe(`Number of items per page (max ${MAX_PAGE_SIZE})`)
}).strict();

// Response format schema
export const ResponseFormatSchema = z.nativeEnum(ResponseFormat)
  .default(ResponseFormat.MARKDOWN)
  .describe("Output format: 'markdown' for human-readable or 'json' for machine-readable");

/** ISO change cursor for FreeAgent updated_since filters (event-based MCP watches). */
export const UpdatedSinceSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
  .optional()
  .describe(
    "ISO 8601 timestamp (e.g. 2026-12-02T06:00:00Z). Passed through to FreeAgent as updated_since so each poll returns only new/edited rows. Prefer this over from_date for event-based watches."
  );

/** Relative alternative when the caller cannot store an absolute ISO cursor. */
export const DaysBackSchema = z.number()
  .int()
  .min(1)
  .max(365)
  .optional()
  .describe(
    "Relative alternative to updated_since: include rows updated in the last N days. Ignored when updated_since is set."
  );

// Tool-search schemas (meta-tools used when FREEAGENT_TOOL_SEARCH=true)
export const SearchToolsInputSchema = z.object({
  query: z.string()
    .min(1)
    .describe(
      "Query for the FreeAgent tool catalog. Forms: 'select:name1,name2' to fetch specific tools by exact name; '+must_have optional' to require certain keywords and rank by the rest; or plain keywords for a ranked search (e.g. 'list invoices', 'reconcile bank transaction')."
    ),
  max_results: z.number()
    .int()
    .min(1)
    .max(50)
    .default(5)
    .describe("Maximum number of tool schemas to return (default 5). Ignored for 'select:' queries, which return every named tool."),
}).strict();

export const CallToolInputSchema = z.object({
  name: z.string()
    .min(1)
    .describe("Exact name of a FreeAgent tool from the catalog (e.g. 'freeagent_list_invoices'). Discover names with freeagent_search_tools first."),
  // Free-form bag of JSON values. JSON Schema normalizes the Zod catchall to
  // additionalProperties: true (not {}), which picky MCP clients require.
  arguments: z.record(z.string(), z.unknown())
    .default({})
    .describe("Arguments object matching the target tool's input schema. Use freeagent_search_tools to fetch the schema if unknown."),
}).strict();

// Contact schemas
export const ListContactsInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum([
    "created_at",
    "updated_at",
    "first_name",
    "last_name",
    "organisation_name",
    "-created_at",
    "-updated_at",
    "-first_name",
    "-last_name",
    "-organisation_name"
  ])
    .optional()
    .describe("Field to sort by (prefix with '-' for descending). Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetContactInputSchema = z.object({
  contact_id: z.string()
    .min(1)
    .describe("The FreeAgent contact ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const CreateContactInputSchema = z.object({
  first_name: z.string().optional().describe("Contact's first name"),
  last_name: z.string().optional().describe("Contact's last name"),
  organisation_name: z.string().optional().describe("Organisation name"),
  email: z.string().email().optional().describe("Email address"),
  phone_number: z.string().optional().describe("Phone number"),
  mobile: z.string().optional().describe("Mobile number"),
  address1: z.string().optional().describe("Address line 1"),
  address2: z.string().optional().describe("Address line 2"),
  town: z.string().optional().describe("Town/City"),
  region: z.string().optional().describe("Region/County/State"),
  postcode: z.string().optional().describe("Postal code"),
  country: z.string().optional().describe("Country name as FreeAgent spells it (e.g., 'United Kingdom', 'Germany')"),
  sales_tax_registration_number: z.string().optional().describe("Contact's VAT/sales tax registration number (e.g., 'DE123456789')"),
  charge_sales_tax: z.enum(["Auto", "Always", "Never"]).optional().describe("Whether invoices to this contact charge sales tax")
}).strict();

// Invoice schemas
export const ListInvoicesInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["all", "recent_open_or_overdue", "draft", "scheduled", "sent", "overdue"])
    .optional()
    .describe("Filter invoices by status view"),
  contact: z.string().optional().describe("Filter by contact URL or ID"),
  project: z.string().optional().describe("Filter by project URL or ID"),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum([
    "created_at",
    "updated_at",
    "dated_on",
    "due_on",
    "-created_at",
    "-updated_at",
    "-dated_on",
    "-due_on"
  ])
    .optional()
    .describe("Field to sort by (prefix with '-' for descending). Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetInvoiceInputSchema = z.object({
  invoice_id: z.string()
    .min(1)
    .describe("The FreeAgent invoice ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const CreateInvoiceInputSchema = z.object({
  contact: z.string()
    .optional()
    .describe("Contact URL or ID to invoice. If omitted, the server will elicit a choice from the user when the client supports form elicitation; otherwise the call fails with a clear error."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Invoice date in YYYY-MM-DD format"),
  due_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Due date in YYYY-MM-DD format"),
  reference: z.string().optional().describe("Invoice reference number"),
  currency: z.string()
    .length(3)
    .default("GBP")
    .describe("Currency code (e.g., GBP, USD, EUR)"),
  comments: z.string().optional().describe("Comments for the invoice"),
  payment_terms_in_days: z.number().int().optional().describe("Payment terms in days"),
  discount_percent: z.string()
    .optional()
    .describe("Discount to apply, as a decimal string (e.g., '20' for 20%)."),
  ec_status: InvoiceEcStatusSchema.optional(),
  place_of_supply: z.string()
    .optional()
    .describe("Customer's country name, required by FreeAgent when ec_status is 'EC VAT MOSS' (e.g., 'Germany')"),
  invoice_items: z.array(z.object({
    item_type: z.string().describe("Item type (e.g., 'Hours', 'Days', 'Products')"),
    description: z.string().describe("Item description"),
    price: z.string().describe("Price per unit"),
    quantity: z.string().describe("Quantity"),
    sales_tax_rate: z.string().optional().describe("VAT rate as a percentage string (e.g., '20.0', or '19.0' for German OSS). Omit to use FreeAgent's default.")
  })).min(1).describe("Array of invoice line items")
}).strict();

// Expense schemas
export const ListExpensesInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["recent", "awaiting_receipt", "all"])
    .optional()
    .describe("Filter expenses by view"),
  from_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter expenses by dated_on from this date (YYYY-MM-DD). Prefer updated_since for watches."),
  to_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter expenses by dated_on to this date (YYYY-MM-DD)"),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum(["updated_at", "-updated_at", "dated_on", "-dated_on"])
    .optional()
    .describe("Client-side sort of the returned page. Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetExpenseInputSchema = z.object({
  expense_id: z.string()
    .min(1)
    .describe("The FreeAgent expense ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

// Attachment schema for expenses and bank transaction explanations.
// Exactly one source: path (local), upload_id (S3 staging), or data (inline base64).
export const AttachmentContentTypeSchema = z.enum([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
]);

export const AttachmentSchema = z.object({
  path: z.string()
    .optional()
    .describe(
      "Local file path under FREEAGENT_ATTACHMENTS_DIR. Best for stdio or container MCP (mount a receipts volume) — the server reads and encodes the file so the model never emits base64. Not usable on remote hosts that cannot see your disk (e.g. Vercel)."
    ),
  data: z.string()
    .optional()
    .describe(
      "Base64 encoded file content (fallback). Prefer path locally or upload_id on remote MCP. For large inline files, gzip first then Base64 encode and set is_gzipped=true."
    ),
  upload_id: z.string()
    .optional()
    .describe(
      "Opaque token from freeagent_prepare_attachment_upload after the host PUT the file to the returned URL. Prefer this on remote MCP."
    ),
  is_gzipped: z.boolean()
    .optional()
    .describe(
      "Set to true if inline data is gzip-compressed before Base64 encoding (default: false). Only valid with data."
    ),
  file_name: z.string()
    .optional()
    .describe(
      "Original filename. Required with data; optional with path/upload_id (inferred from the file or staging token)."
    ),
  content_type: AttachmentContentTypeSchema
    .optional()
    .describe(
      "MIME type. Required with data; optional with path/upload_id (inferred from extension or staging token)."
    ),
  description: z.string().optional().describe("Optional description of the attachment"),
}).strict();

export const PrepareAttachmentUploadInputSchema = z.object({
  file_name: z.string().min(1).describe("Original filename (e.g. receipt.pdf)"),
  content_type: AttachmentContentTypeSchema.describe("MIME type of the file to upload"),
  size: z.number()
    .int()
    .positive()
    .max(5 * 1024 * 1024)
    .describe("Exact file size in bytes (max 5242880 / 5MB). Must match the PUT body."),
  response_format: ResponseFormatSchema,
}).strict();

export const CreateExpenseInputSchema = z.object({
  user: z.string()
    .optional()
    .describe(
      "User who incurred the expense. Accepts email, numeric ID, or URL. Defaults to the sole user on the account when there is exactly one."
    ),
  category: z.string()
    .min(1)
    .describe(
      "Category name (e.g. 'Travel'), nominal code (e.g. '285'), or URL. Use 'Mileage' for mileage expenses. Resolved server-side."
    ),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Date of expense in YYYY-MM-DD format. Defaults to today."),
  description: z.string()
    .optional()
    .describe("Description of the expense"),
  amount: z.string()
    .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a positive decimal like '12.50'")
    .optional()
    .describe(
      "POSITIVE amount in the major currency unit (e.g. '12.50'). Prefer this over gross_value — the tool applies FreeAgent's sign via `kind`. Do not pass a negative value."
    ),
  kind: z.enum(["expense", "refund"])
    .optional()
    .describe(
      "Used with `amount`. 'expense' (default) = money out (negative gross_value). 'refund' = money back to the claimant (positive gross_value)."
    ),
  gross_value: z.string()
    .optional()
    .describe(
      "Raw FreeAgent total including tax. Prefer `amount` + `kind` instead. If you use this: NEGATIVE for normal expenses (e.g. '-10.00'), POSITIVE for refunds. Mutually exclusive with `amount`. Required (via amount or gross_value) unless this is a mileage claim."
    ),
  sales_tax_rate: z.string()
    .optional()
    .describe("Sales tax rate as decimal (e.g., '0.20' for 20%)"),
  manual_sales_tax_amount: z.string()
    .optional()
    .describe("Manual sales tax amount (overrides sales_tax_rate)"),
  currency: z.string()
    .length(3)
    .optional()
    .describe("Currency code (e.g., GBP, USD, EUR)"),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge"])
    .optional()
    .describe("EC (European Community) status for the expense (Note: EC Goods and EC Services invalid for transactions dated 2021-01-01+ in Great Britain)"),
  receipt_reference: z.string()
    .optional()
    .describe("Receipt reference identifier"),
  attachment: AttachmentSchema
    .optional()
    .describe("File attachment (receipt) for the expense"),
  project: z.string()
    .optional()
    .describe("Project URL or ID to associate with expense"),
  // Recurring expense fields
  recurring: z.enum(["Weekly", "Two Weekly", "Four Weekly", "Two Monthly", "Quarterly", "Biannually", "Annually", "2-Yearly"])
    .optional()
    .describe("Recurring frequency for repeating expenses"),
  next_recurs_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Next recurrence date in YYYY-MM-DD format (for recurring expenses)"),
  recurring_end_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("End date for recurring expenses in YYYY-MM-DD format"),
  // Mileage-specific fields
  mileage_vehicle_type: z.enum(["Car", "Motorcycle", "Bicycle"])
    .optional()
    .describe("Vehicle type for mileage expenses (API field: vehicle_type)"),
  miles: z.string()
    .optional()
    .describe("Distance traveled in miles (decimal string) (API field: mileage)"),
  initial_mileage: z.string()
    .optional()
    .describe("Starting odometer reading"),
  mileage_type: z.enum(["Business", "Personal"])
    .optional()
    .describe("Type of mileage"),
  engine_type: z.enum(["Petrol", "Diesel", "LPG", "Electric", "Electric (Home charger)", "Electric (Public charger)"])
    .optional()
    .describe("Engine type for mileage expenses (affects rate calculation)"),
  engine_size: z.string()
    .optional()
    .describe("Engine size (depends on engine_type selection)"),
  reclaim_mileage: z.number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Mileage reclaim method: 0 = rebill only (default), 1 = AMAP rate")
}).strict().superRefine((data, ctx) => {
  if (data.amount !== undefined && data.gross_value !== undefined) {
    ctx.addIssue({
      code: "custom",
      message: "Provide `amount` (with optional `kind`) or `gross_value`, not both.",
      path: ["amount"],
    });
  }
  if (data.kind !== undefined && data.amount === undefined) {
    ctx.addIssue({
      code: "custom",
      message: "`kind` is only valid with `amount`. Omit `kind` when using `gross_value`.",
      path: ["kind"],
    });
  }
  const isMileage = data.miles !== undefined;
  if (!isMileage && data.amount === undefined && data.gross_value === undefined) {
    ctx.addIssue({
      code: "custom",
      message:
        "Provide `amount` (preferred) or `gross_value` for regular expenses. Mileage claims may omit both when `miles` is set.",
      path: ["amount"],
    });
  }
});

export const UpdateExpenseInputSchema = z.object({
  expense_id: z.string()
    .min(1)
    .describe("The FreeAgent expense ID (numeric) or full URL"),
  user: z.string()
    .optional()
    .describe("User URL or ID who incurred the expense"),
  category: z.string()
    .optional()
    .describe("Expense category URL or ID"),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Date of expense in YYYY-MM-DD format"),
  description: z.string()
    .optional()
    .describe("Description of the expense"),
  gross_value: z.string()
    .optional()
    .describe("Total amount including tax (decimal string). IMPORTANT: Use NEGATIVE values for normal expenses (e.g., '-10.00' for a £10 expense). Positive values create refunds due FROM the claimant. Required unless category is 'Mileage'."),
  sales_tax_rate: z.string()
    .optional()
    .describe("Sales tax rate as decimal (e.g., '0.20' for 20%)"),
  manual_sales_tax_amount: z.string()
    .optional()
    .describe("Manual sales tax amount (overrides sales_tax_rate)"),
  currency: z.string()
    .length(3)
    .optional()
    .describe("Currency code (e.g., GBP, USD, EUR)"),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge"])
    .optional()
    .describe("EC (European Community) status for the expense (Note: EC Goods and EC Services invalid for transactions dated 2021-01-01+ in Great Britain)"),
  receipt_reference: z.string()
    .optional()
    .describe("Receipt reference identifier"),
  attachment: AttachmentSchema
    .optional()
    .describe("File attachment (receipt) for the expense"),
  project: z.string()
    .optional()
    .describe("Project URL or ID to associate with expense"),
  // Recurring expense fields
  recurring: z.enum(["Weekly", "Two Weekly", "Four Weekly", "Two Monthly", "Quarterly", "Biannually", "Annually", "2-Yearly"])
    .optional()
    .describe("Recurring frequency for repeating expenses"),
  next_recurs_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Next recurrence date in YYYY-MM-DD format (for recurring expenses)"),
  recurring_end_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("End date for recurring expenses in YYYY-MM-DD format"),
  // Mileage-specific fields
  mileage_vehicle_type: z.enum(["Car", "Motorcycle", "Bicycle"])
    .optional()
    .describe("Vehicle type for mileage expenses (API field: vehicle_type)"),
  miles: z.string()
    .optional()
    .describe("Distance traveled in miles (decimal string) (API field: mileage)"),
  initial_mileage: z.string()
    .optional()
    .describe("Starting odometer reading"),
  mileage_type: z.enum(["Business", "Personal"])
    .optional()
    .describe("Type of mileage"),
  engine_type: z.enum(["Petrol", "Diesel", "LPG", "Electric", "Electric (Home charger)", "Electric (Public charger)"])
    .optional()
    .describe("Engine type for mileage expenses (affects rate calculation)"),
  engine_size: z.string()
    .optional()
    .describe("Engine size (depends on engine_type selection)"),
  reclaim_mileage: z.number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Mileage reclaim method: 0 = rebill only (default), 1 = AMAP rate")
}).strict();

// Project schemas
export const ListProjectsInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["active", "completed", "cancelled", "all"])
    .optional()
    .describe("Filter projects by status"),
  contact: z.string().optional().describe("Filter by contact URL or ID"),
  response_format: ResponseFormatSchema
}).strict();

export const GetProjectInputSchema = z.object({
  project_id: z.string()
    .min(1)
    .describe("The FreeAgent project ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const CreateProjectInputSchema = z.object({
  contact: z.string()
    .min(1)
    .describe("Contact URL or ID this project is for"),
  name: z.string()
    .min(1)
    .describe("Name of the project"),
  budget: z.string()
    .describe("Budget amount (decimal string)"),
  budget_units: z.enum(["Hours", "Days", "Monetary"])
    .describe("Units for the budget"),
  status: z.enum(["Active", "Completed", "Cancelled", "Hidden"])
    .default("Active")
    .describe("Status of the project"),
  currency: z.string()
    .length(3)
    .default("GBP")
    .describe("Currency code (e.g., GBP, USD, EUR)"),
  uses_project_invoice_sequence: z.boolean()
    .default(false)
    .describe("Use project-specific invoice numbering"),
  is_ir35: z.boolean()
    .default(false)
    .describe("Whether project is subject to IR35"),
  contract_po_reference: z.string()
    .optional()
    .describe("Purchase order reference"),
  starts_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Project start date (YYYY-MM-DD)"),
  ends_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Project end date (YYYY-MM-DD)"),
  normal_billing_rate: z.string()
    .optional()
    .describe("Billing rate (decimal string)"),
  billing_period: z.enum(["hour", "day"])
    .optional()
    .describe("Billing period"),
  hours_per_day: z.string()
    .default("8")
    .describe("Hours per working day (decimal string)"),
  include_unbilled_time_in_profitability: z.boolean()
    .optional()
    .describe("Include unbilled time in profit calculations")
}).strict();

// Task schemas
export const ListTasksInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["active", "completed", "hidden", "all"])
    .optional()
    .describe("Filter tasks by status"),
  project: z.string()
    .optional()
    .describe("Filter by project URL or ID"),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum([
    "name",
    "project",
    "billing_rate",
    "created_at",
    "updated_at",
    "-created_at",
    "-updated_at"
  ])
    .optional()
    .describe("Field to sort by. Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetTaskInputSchema = z.object({
  task_id: z.string()
    .min(1)
    .describe("The FreeAgent task ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const CreateTaskInputSchema = z.object({
  project: z.string()
    .min(1)
    .describe("Project URL or ID this task belongs to"),
  name: z.string()
    .min(1)
    .describe("Name of the task"),
  is_billable: z.boolean()
    .default(true)
    .describe("Whether this task is billable"),
  status: z.enum(["Active", "Completed", "Hidden"])
    .default("Active")
    .describe("Status of the task"),
  billing_rate: z.string()
    .optional()
    .describe("Billing rate (decimal string)"),
  billing_period: z.enum(["hour", "day"])
    .optional()
    .describe("Billing period (hour or day)")
}).strict();

// Category schemas
export const ListCategoriesInputSchema = z.object({
  view: z.enum(["all", "standard", "custom"])
    .optional()
    .describe("Filter categories by type (all, standard system categories, or custom user-created)"),
  response_format: ResponseFormatSchema
}).strict();

export const GetCategoryInputSchema = z.object({
  nominal_code: z.string()
    .min(1)
    .describe("The FreeAgent category nominal code or full URL"),
  response_format: ResponseFormatSchema
}).strict();

// Bank account schemas
export const ListBankAccountsInputSchema = z.object({
  response_format: ResponseFormatSchema
}).strict();

export const GetBankAccountInputSchema = z.object({
  bank_account_id: z.string()
    .min(1)
    .describe("The FreeAgent bank account ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

// Bank transaction schemas
export const ListBankTransactionsInputSchema = z.object({
  bank_account: z.string()
    .optional()
    .describe(
      "Bank account URL or ID. Omit with updated_since/days_back to fan out across all accounts in one watch (each row still includes bank_account)."
    ),
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  from_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter transactions from this date (YYYY-MM-DD)"),
  to_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter transactions to this date (YYYY-MM-DD)"),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  view: z.enum(["all", "unexplained", "explained", "manual", "imported", "marked_for_review"])
    .optional()
    .describe("Filter transactions by view"),
  sort: z.enum(["updated_at", "-updated_at", "dated_on", "-dated_on"])
    .optional()
    .describe(
      "Client-side sort of the returned page. Default -updated_at (newest first) when updated_since or days_back is set; otherwise FreeAgent order."
    ),
  response_format: ResponseFormatSchema
}).strict();

export const GetBankTransactionInputSchema = z.object({
  bank_transaction_id: z.string()
    .min(1)
    .describe("The FreeAgent bank transaction ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

// Timeslip schemas
export const ListTimeslipsInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  from_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter timeslips by dated_on from this date (YYYY-MM-DD). Prefer updated_since for watches."),
  to_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter timeslips by dated_on to this date (YYYY-MM-DD)"),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  view: z.enum(["all", "unbilled", "running"])
    .optional()
    .describe("Filter timeslips by view"),
  user: z.string()
    .optional()
    .describe("Filter by user URL or ID"),
  project: z.string()
    .optional()
    .describe("Filter by project URL or ID"),
  sort: z.enum(["updated_at", "-updated_at", "dated_on", "-dated_on"])
    .optional()
    .describe("Client-side sort of the returned page. Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetTimeslipInputSchema = z.object({
  timeslip_id: z.string()
    .min(1)
    .describe("The FreeAgent timeslip ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const CreateTimeslipInputSchema = z.object({
  task: z.string()
    .min(1)
    .describe("Task URL or ID"),
  user: z.string()
    .min(1)
    .describe("User URL or ID who performed the work"),
  project: z.string()
    .min(1)
    .describe("Project URL or ID"),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Date of work in YYYY-MM-DD format"),
  hours: z.string()
    .describe("Hours worked (decimal string, e.g., '7.5')"),
  comment: z.string()
    .optional()
    .describe("Description or comment about the work performed")
}).strict();

// Bank transaction explanation schemas
export const ListBankTransactionExplanationsInputSchema = z.object({
  bank_account: z.string()
    .optional()
    .describe(
      "Optional filter by bank account URL or ID. Omit to list across all accounts in one call (each row includes bank_account)."
    ),
  from_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter explanations by dated_on from this date (YYYY-MM-DD). Not a change cursor — prefer updated_since for watches."),
  to_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter explanations by dated_on to this date (YYYY-MM-DD)"),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum(["updated_at", "-updated_at", "dated_on", "-dated_on"])
    .optional()
    .describe(
      "Sort returned rows. Default -updated_at (newest first) so recent changes are not buried past the page limit. FreeAgent has no sort param for this endpoint; sorting is applied client-side to the fetched page (or merged multi-account set)."
    ),
  include_bank_transaction: z.boolean()
    .optional()
    .describe(
      "When true, hydrate each row with bank_transaction_description from the linked bank transaction. Recommended for small change-detection windows (updated_since / days_back). Defaults to false when omitted."
    ),
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  response_format: ResponseFormatSchema
}).strict();

export const GetBankTransactionExplanationInputSchema = z.object({
  bank_transaction_explanation_id: z.string()
    .min(1)
    .describe("The FreeAgent bank transaction explanation ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const ListBankTransactionExplanationAttachmentsInputSchema = z.object({
  bank_transaction_explanation_id: z.string()
    .min(1)
    .describe("The FreeAgent bank transaction explanation ID (numeric) or full URL"),
  response_format: ResponseFormatSchema
}).strict();

export const CreateBankTransactionExplanationInputSchema = z.object({
  bank_transaction: z.string()
    .min(1)
    .describe("Bank transaction URL or ID to explain"),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Transaction date in YYYY-MM-DD format"),
  description: z.string()
    .optional()
    .describe("Description of the transaction"),
  gross_value: z.string()
    .describe("Transaction amount (decimal string, negative for debits)"),
  category: z.string()
    .optional()
    .describe("Category URL or ID for the transaction"),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge", "EC VAT MOSS"])
    .optional()
    .describe("EC (European Community) status for the transaction (Note: EC Goods and EC Services invalid for transactions dated 2021-01-01+ in Great Britain)"),
  marked_for_review: z.boolean()
    .optional()
    .describe("Whether the explanation is marked for review (true if guessed/awaiting approval, false otherwise)"),
  receipt_reference: z.string()
    .optional()
    .describe("Reference identifier for the receipt or transaction"),
  // Link to other entities
  paid_invoice: z.string()
    .optional()
    .describe("Invoice URL or ID that this transaction pays"),
  paid_bill: z.string()
    .optional()
    .describe("Bill URL or ID that this transaction pays"),
  paid_user: z.string()
    .optional()
    .describe("User URL or ID for money paid to/from user"),
  project: z.string()
    .optional()
    .describe("Project URL or ID to associate with transaction"),
  // Tax information
  sales_tax_rate: z.string()
    .optional()
    .describe("Sales tax rate as decimal (e.g., '0.20' for 20%)"),
  sales_tax_value: z.string()
    .optional()
    .describe("Sales tax amount"),
  // Transfer information
  transfer_bank_account: z.string()
    .optional()
    .describe("Destination bank account URL or ID for transfers"),
  // Attachments — posted via Explanation Attachments API after create
  attachment: AttachmentSchema
    .optional()
    .describe(
      "Optional single receipt to attach after create. Prefer `attachments` to upload several (max 10 per call, 50 total)."
    ),
  attachments: z
    .array(AttachmentSchema)
    .min(1)
    .max(10)
    .optional()
    .describe(
      "Up to 10 receipts to attach after create (Attachments API; max 50 total per explanation). Can combine with singular `attachment`."
    )
}).strict();

export const UpdateBankTransactionExplanationInputSchema = z.object({
  bank_transaction_explanation_id: z.string()
    .min(1)
    .describe("The FreeAgent bank transaction explanation ID (numeric) or full URL"),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Transaction date in YYYY-MM-DD format"),
  description: z.string()
    .optional()
    .describe("Description of the transaction"),
  gross_value: z.string()
    .optional()
    .describe("Transaction amount (decimal string, negative for debits)"),
  category: z.string()
    .optional()
    .describe("Category URL or ID for the transaction"),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge", "EC VAT MOSS"])
    .optional()
    .describe("EC (European Community) status for the transaction (Note: EC Goods and EC Services invalid for transactions dated 2021-01-01+ in Great Britain)"),
  marked_for_review: z.boolean()
    .optional()
    .describe("Whether the explanation is marked for review (true if guessed/awaiting approval, false otherwise)"),
  receipt_reference: z.string()
    .optional()
    .describe("Reference identifier for the receipt or transaction"),
  // Link to other entities
  paid_invoice: z.string()
    .optional()
    .describe("Invoice URL or ID that this transaction pays"),
  paid_bill: z.string()
    .optional()
    .describe("Bill URL or ID that this transaction pays"),
  paid_user: z.string()
    .optional()
    .describe("User URL or ID for money paid to/from user"),
  project: z.string()
    .optional()
    .describe("Project URL or ID to associate with transaction"),
  // Tax information
  sales_tax_rate: z.string()
    .optional()
    .describe("Sales tax rate as decimal (e.g., '0.20' for 20%)"),
  sales_tax_value: z.string()
    .optional()
    .describe("Sales tax amount"),
  // Transfer information
  transfer_bank_account: z.string()
    .optional()
    .describe("Destination bank account URL or ID for transfers"),
  // Attachments — ADD via Attachments API (does not replace existing files)
  attachment: AttachmentSchema
    .optional()
    .describe(
      "Single receipt to ADD (does not replace existing; max 50 total). Prefer `attachments` for several files."
    ),
  attachments: z
    .array(AttachmentSchema)
    .min(1)
    .max(10)
    .optional()
    .describe(
      "Up to 10 receipts to ADD in one call (does not replace existing; max 50 total). Same path/upload_id/data modes as expenses."
    )
}).strict();

export const UpdateTimeslipInputSchema = z.object({
  timeslip_id: z.string()
    .min(1)
    .describe("The FreeAgent timeslip ID (numeric) or full URL."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Updated date of work in YYYY-MM-DD format."),
  hours: z.string()
    .optional()
    .describe("Updated hours worked (decimal string, e.g., '7.5')."),
  comment: z.string()
    .optional()
    .describe("Updated description or comment about the work performed."),
  task: z.string()
    .optional()
    .describe("Updated task URL or ID."),
  project: z.string()
    .optional()
    .describe("Updated project URL or ID."),
  billed_on_invoice: z.string()
    .optional()
    .describe("Link this timeslip to an invoice URL. Note: FreeAgent may reject writes to this field outside of its native 'invoice from timeslips' flow; the tool surfaces any rejection clearly.")
}).strict();

// Bill schemas
export const ListBillsInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["recent", "open", "overdue", "paid", "all"])
    .optional()
    .describe("Filter bills by status view."),
  contact: z.string().optional().describe("Filter by contact (supplier) URL or ID."),
  from_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter bills dated on or after this date (YYYY-MM-DD). Prefer updated_since for watches."),
  to_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Filter bills dated on or before this date (YYYY-MM-DD)."),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum([
    "created_at",
    "updated_at",
    "dated_on",
    "due_on",
    "-created_at",
    "-updated_at",
    "-dated_on",
    "-due_on"
  ])
    .optional()
    .describe("Field to sort by (prefix with '-' for descending). Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetBillInputSchema = z.object({
  bill_id: z.string()
    .min(1)
    .describe("The FreeAgent bill ID (numeric) or full URL."),
  response_format: ResponseFormatSchema
}).strict();

/** Shared bill-item fields for create. FreeAgent uses totals, not unit price. */
export const CreateBillItemSchema = z.object({
  category: z.string().describe("Category URL or nominal code for this line."),
  description: z.string().optional().describe("Line description."),
  total_value: z.string()
    .optional()
    .describe(
      "Gross line amount including sales tax (decimal string). Provide this or total_value_ex_tax — FreeAgent bill items do not use a unit price field."
    ),
  total_value_ex_tax: z.string()
    .optional()
    .describe(
      "Net line amount excluding sales tax (decimal string). Provide this or total_value."
    ),
  quantity: z.string()
    .optional()
    .describe("Quantity as decimal string. Defaults to 1 when omitted."),
  sales_tax_rate: z.string()
    .optional()
    .describe(
      "Sales tax rate as a percentage string (e.g. '20' or '20.0' for 20%). Fractions like '0.20' are accepted and converted to percent."
    ),
}).strict();

/** Bill-item fields for update: include url to edit/delete existing lines. */
export const UpdateBillItemSchema = z.object({
  url: z.string()
    .optional()
    .describe(
      "Bill item URL to update or delete. Required when editing an existing line. Use an empty string to create a new line item."
    ),
  category: z.string()
    .optional()
    .describe("Category URL or nominal code. Required when creating a new line (url empty)."),
  description: z.string().optional().describe("Line description."),
  total_value: z.string()
    .optional()
    .describe("Gross line amount including sales tax (decimal string)."),
  total_value_ex_tax: z.string()
    .optional()
    .describe("Net line amount excluding sales tax (decimal string)."),
  quantity: z.string().optional().describe("Quantity as decimal string."),
  sales_tax_rate: z.string()
    .optional()
    .describe(
      "Sales tax rate as a percentage string (e.g. '20' or '20.0'). Fractions like '0.20' are accepted and converted to percent."
    ),
  _destroy: z.union([z.boolean(), z.literal(1), z.literal(0)])
    .optional()
    .describe("Set true (or 1) with url to delete this bill item."),
}).strict();

export const CreateBillInputSchema = z.object({
  contact: z.string()
    .min(1)
    .describe("Supplier contact URL or ID."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Bill date in YYYY-MM-DD format."),
  due_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Due date in YYYY-MM-DD format."),
  reference: z.string()
    .optional()
    .describe("Bill reference number (e.g. supplier's invoice number)."),
  currency: z.string()
    .length(3)
    .optional()
    .describe("Currency code (e.g. 'GBP', 'USD'). Defaults to the company's currency."),
  comments: z.string().optional().describe("Internal comments for the bill."),
  payment_terms_in_days: z.number().int().optional().describe("Payment terms in days."),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge"])
    .optional()
    .describe("EC status. Defaults to 'UK/Non-EC'."),
  bill_items: z.array(CreateBillItemSchema)
    .min(1)
    .describe(
      "Array of bill line items. Each item needs total_value (gross) or total_value_ex_tax (net)."
    ),
  attachment: AttachmentSchema
    .optional()
    .describe(
      "Supplier invoice / receipt file. Prefer path locally, upload_id on remote MCP (via freeagent_prepare_attachment_upload), or inline data as a fallback."
    ),
}).strict();

export const UpdateBillInputSchema = z.object({
  bill_id: z.string()
    .min(1)
    .describe("The FreeAgent bill ID (numeric) or full URL."),
  contact: z.string().optional().describe("Supplier contact URL or ID."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Bill date in YYYY-MM-DD format."),
  due_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Due date in YYYY-MM-DD format."),
  reference: z.string().optional().describe("Bill reference number."),
  currency: z.string().length(3).optional().describe("Currency code (e.g. 'GBP')."),
  comments: z.string().optional().describe("Internal comments for the bill."),
  payment_terms_in_days: z.number().int().optional().describe("Payment terms in days."),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge"])
    .optional()
    .describe("EC status."),
  bill_items: z.array(UpdateBillItemSchema)
    .optional()
    .describe(
      "Line items to create/update/delete. Existing lines require url; new lines use url ''; delete with url + _destroy."
    ),
  attachment: AttachmentSchema
    .optional()
    .describe(
      "Replace/set the bill attachment. Prefer path, upload_id (from freeagent_prepare_attachment_upload), or inline data."
    ),
}).strict();

// Estimate schemas
export const ListEstimatesInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["all", "draft", "sent", "approved", "rejected", "cancelled", "invoiced"])
    .optional()
    .describe("Filter estimates by status."),
  contact: z.string().optional().describe("Filter by contact URL or ID."),
  project: z.string().optional().describe("Filter by project URL or ID."),
  updated_since: UpdatedSinceSchema,
  days_back: DaysBackSchema,
  sort: z.enum([
    "created_at",
    "updated_at",
    "dated_on",
    "-created_at",
    "-updated_at",
    "-dated_on"
  ])
    .optional()
    .describe("Field to sort by (prefix with '-' for descending). Defaults to -updated_at when change filters are set."),
  response_format: ResponseFormatSchema
}).strict();

export const GetEstimateInputSchema = z.object({
  estimate_id: z.string()
    .min(1)
    .describe("The FreeAgent estimate ID (numeric) or full URL."),
  response_format: ResponseFormatSchema
}).strict();

export const CreateEstimateInputSchema = z.object({
  contact: z.string()
    .min(1)
    .describe("Contact URL or ID to estimate for."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Estimate date in YYYY-MM-DD format."),
  expires_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Expiry date in YYYY-MM-DD format."),
  reference: z.string().optional().describe("Estimate reference (e.g. 'EST-001')."),
  currency: z.string()
    .length(3)
    .default("GBP")
    .describe("Currency code (e.g. 'GBP', 'USD')."),
  comments: z.string().optional().describe("Comments shown on the estimate."),
  terms_and_conditions: z.string().optional().describe("Terms & conditions text."),
  payment_terms_in_days: z.number().int().optional().describe("Payment terms in days."),
  discount_percent: z.string()
    .optional()
    .describe("Discount to apply, as a decimal string (e.g., '20' for 20%)."),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge"])
    .optional()
    .describe("EC status. Defaults to 'UK/Non-EC'."),
  estimate_items: z.array(z.object({
    item_type: z.string().describe("Item type (e.g. 'Hours', 'Days', 'Products')."),
    description: z.string().describe("Item description."),
    price: z.string().describe("Price per unit."),
    quantity: z.string().describe("Quantity."),
    sales_tax_rate: z.string().optional().describe("Sales tax rate (e.g. '0.20' for 20%).")
  })).min(1).describe("Array of estimate line items.")
}).strict();

export const TransitionEstimateInputSchema = z.object({
  estimate_id: z.string()
    .min(1)
    .describe("The FreeAgent estimate ID (numeric) or full URL."),
  action: z.enum([
    "mark_as_sent",
    "mark_as_approved",
    "mark_as_rejected",
    "mark_as_cancelled",
    "mark_as_draft",
    "convert_to_invoice"
  ])
    .describe("Transition to apply. 'mark_as_sent' Draft→Sent, 'mark_as_approved' after client accepts, 'mark_as_rejected'/'mark_as_cancelled' close the estimate, 'mark_as_draft' rolls back, 'convert_to_invoice' creates an invoice from the approved estimate.")
}).strict();

// Recurring invoice schemas (read-only)
export const ListRecurringInvoicesInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  view: z.enum(["all", "active", "cancelled"])
    .optional()
    .describe("Filter recurring invoices by status."),
  contact: z.string().optional().describe("Filter by contact URL or ID."),
  response_format: ResponseFormatSchema
}).strict();

export const GetRecurringInvoiceInputSchema = z.object({
  recurring_invoice_id: z.string()
    .min(1)
    .describe("The FreeAgent recurring invoice ID (numeric) or full URL."),
  response_format: ResponseFormatSchema
}).strict();

// Price list item schemas
export const ListPriceListItemsInputSchema = z.object({
  page: PaginationSchema.shape.page,
  per_page: PaginationSchema.shape.per_page,
  response_format: ResponseFormatSchema
}).strict();

export const GetPriceListItemInputSchema = z.object({
  price_list_item_id: z.string()
    .min(1)
    .describe("The FreeAgent price list item ID (numeric) or full URL."),
  response_format: ResponseFormatSchema
}).strict();

export const CreatePriceListItemInputSchema = z.object({
  description: z.string().min(1).describe("Item description (shown on invoices)."),
  price: z.string().describe("Unit price as decimal string."),
  item_type: z.string().default("Products").describe("Item type (e.g. 'Products', 'Hours', 'Days')."),
  sales_tax_rate: z.string().optional().describe("Sales tax rate as decimal (e.g. '0.20' for 20%)."),
  category: z.string().optional().describe("Category URL or nominal code.")
}).strict();

// Transition a FreeAgent invoice between lifecycle states.
export const TransitionInvoiceInputSchema = z.object({
  invoice_id: z.string()
    .min(1)
    .describe("The FreeAgent invoice ID (numeric) or full URL."),
  action: z.enum([
    "mark_as_sent",
    "mark_as_cancelled",
    "mark_as_draft",
    "mark_as_scheduled",
    "convert_to_credit_note"
  ])
    .describe("Transition to apply. 'mark_as_sent' moves Draft → Sent, 'mark_as_cancelled' voids a sent invoice, 'mark_as_draft' rolls back to Draft, 'mark_as_scheduled' queues a future send, 'convert_to_credit_note' creates a credit note against the invoice.")
}).strict();

// Intent-bundle: draft an invoice from a contact's unbilled timeslips.
export const InvoiceFromTimeslipsInputSchema = z.object({
  contact: z.string()
    .min(1)
    .describe("Contact to invoice. Accepts a contact name, numeric ID, or URL."),
  project: z.string()
    .optional()
    .describe("Optional: limit to a single project (URL or ID). Omit to invoice across all of the contact's active projects."),
  from_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Include timeslips dated on or after this date (YYYY-MM-DD). Defaults to the first day of the previous month."),
  to_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Include timeslips dated on or before this date (YYYY-MM-DD). Defaults to today."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Invoice date (YYYY-MM-DD). Defaults to today."),
  due_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Invoice due date (YYYY-MM-DD)."),
  reference: z.string()
    .optional()
    .describe("Invoice reference number."),
  currency: z.string()
    .length(3)
    .optional()
    .describe("Currency code (e.g. 'GBP', 'USD'). Defaults to GBP."),
  payment_terms_in_days: z.number()
    .int()
    .optional()
    .describe("Payment terms in days."),
  discount_percent: z.string()
    .optional()
    .describe("Discount to apply to the drafted invoice, as a decimal string (e.g., '20' for 20%)."),
  link_timeslips: z.boolean()
    .default(false)
    .describe("If true, attempt to link the source timeslips to the new invoice by setting `billed_on_invoice` on each. FreeAgent sometimes rejects these writes — any failures are surfaced in the response.")
}).strict();

// Intent-bundle: log a regular expense with human-friendly inputs.
export const LogExpenseInputSchema = z.object({
  amount: z.string()
    .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a positive decimal like '12.50'")
    .describe("Expense amount as a POSITIVE decimal in the major currency unit (e.g. '12.50'). The tool applies the correct sign for you — never pass a negative value."),
  kind: z.enum(["expense", "refund"])
    .default("expense")
    .describe("'expense' (default) = money out of pocket. 'refund' = money coming back to the claimant."),
  category: z.string()
    .min(1)
    .describe("Category name (e.g. 'Travel'), nominal code (e.g. '285'), or full URL. Resolved server-side."),
  description: z.string()
    .optional()
    .describe("Free-text description of the expense."),
  dated_on: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Date of expense in YYYY-MM-DD format. Defaults to today."),
  user: z.string()
    .optional()
    .describe("User who incurred the expense. Accepts email, numeric ID, or URL. Defaults to the sole user on the account when there is exactly one."),
  currency: z.string()
    .length(3)
    .optional()
    .describe("Currency code (e.g. 'GBP', 'USD'). Defaults to the company's currency."),
  sales_tax_rate: z.string()
    .optional()
    .describe("Sales tax rate as decimal (e.g. '0.20' for 20%)."),
  ec_status: z.enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge"])
    .optional()
    .describe("EC status. Defaults to 'UK/Non-EC'."),
  receipt_reference: z.string()
    .optional()
    .describe("Receipt reference identifier."),
  project: z.string()
    .optional()
    .describe("Project URL or ID to associate with the expense.")
}).strict();

// Intent-bundle: reconcile a bank transaction in one call.
export const ReconcileBankTransactionInputSchema = z.object({
  bank_transaction_id: z.string()
    .min(1)
    .describe("The FreeAgent bank transaction ID (numeric) or full URL to reconcile."),
  category: z.string()
    .optional()
    .describe("Category to post this transaction against. Accepts a category name (e.g. 'Travel'), nominal code (e.g. '285'), or full URL. Mutually exclusive with paid_invoice."),
  paid_invoice: z.string()
    .optional()
    .describe("Invoice this transaction pays. Accepts an invoice reference (e.g. 'INV-001'), numeric ID, or full URL. Mutually exclusive with category and paid_bill."),
  paid_bill: z.string()
    .optional()
    .describe("Supplier bill this transaction pays. Accepts a bill reference, numeric ID, or full URL. Mutually exclusive with category and paid_invoice."),
  description: z.string()
    .optional()
    .describe("Free-text description for the explanation."),
  marked_for_review: z.boolean()
    .optional()
    .describe("Set true to flag the explanation for human review (e.g. when the match is a guess)."),
  receipt_reference: z.string()
    .optional()
    .describe("Receipt or transaction reference identifier.")
}).strict();

// Company schema
export const GetCompanyInputSchema = z.object({
  response_format: ResponseFormatSchema
}).strict();

// User schemas
export const ListUsersInputSchema = z.object({
  response_format: ResponseFormatSchema
}).strict();

// Type exports
export type ListContactsInput = z.infer<typeof ListContactsInputSchema>;
export type GetContactInput = z.infer<typeof GetContactInputSchema>;
export type CreateContactInput = z.infer<typeof CreateContactInputSchema>;
export type ListInvoicesInput = z.infer<typeof ListInvoicesInputSchema>;
export type GetInvoiceInput = z.infer<typeof GetInvoiceInputSchema>;
export type CreateInvoiceInput = z.infer<typeof CreateInvoiceInputSchema>;
export type ListExpensesInput = z.infer<typeof ListExpensesInputSchema>;
export type GetExpenseInput = z.infer<typeof GetExpenseInputSchema>;
export type CreateExpenseInput = z.infer<typeof CreateExpenseInputSchema>;
export type UpdateExpenseInput = z.infer<typeof UpdateExpenseInputSchema>;
export type ListProjectsInput = z.infer<typeof ListProjectsInputSchema>;
export type GetProjectInput = z.infer<typeof GetProjectInputSchema>;
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;
export type ListTasksInput = z.infer<typeof ListTasksInputSchema>;
export type GetTaskInput = z.infer<typeof GetTaskInputSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;
export type ListCategoriesInput = z.infer<typeof ListCategoriesInputSchema>;
export type GetCategoryInput = z.infer<typeof GetCategoryInputSchema>;
export type ListBankAccountsInput = z.infer<typeof ListBankAccountsInputSchema>;
export type GetBankAccountInput = z.infer<typeof GetBankAccountInputSchema>;
export type ListBankTransactionsInput = z.infer<typeof ListBankTransactionsInputSchema>;
export type GetBankTransactionInput = z.infer<typeof GetBankTransactionInputSchema>;
export type ListTimeslipsInput = z.infer<typeof ListTimeslipsInputSchema>;
export type GetTimeslipInput = z.infer<typeof GetTimeslipInputSchema>;
export type CreateTimeslipInput = z.infer<typeof CreateTimeslipInputSchema>;
export type UpdateTimeslipInput = z.infer<typeof UpdateTimeslipInputSchema>;
export type ListBankTransactionExplanationsInput = z.infer<typeof ListBankTransactionExplanationsInputSchema>;
export type GetBankTransactionExplanationInput = z.infer<typeof GetBankTransactionExplanationInputSchema>;
export type ListBankTransactionExplanationAttachmentsInput = z.infer<
  typeof ListBankTransactionExplanationAttachmentsInputSchema
>;
export type CreateBankTransactionExplanationInput = z.infer<typeof CreateBankTransactionExplanationInputSchema>;
export type UpdateBankTransactionExplanationInput = z.infer<typeof UpdateBankTransactionExplanationInputSchema>;
export type GetCompanyInput = z.infer<typeof GetCompanyInputSchema>;
export type ListUsersInput = z.infer<typeof ListUsersInputSchema>;
export type ReconcileBankTransactionInput = z.infer<typeof ReconcileBankTransactionInputSchema>;
export type LogExpenseInput = z.infer<typeof LogExpenseInputSchema>;
export type InvoiceFromTimeslipsInput = z.infer<typeof InvoiceFromTimeslipsInputSchema>;
export type TransitionInvoiceInput = z.infer<typeof TransitionInvoiceInputSchema>;
export type ListBillsInput = z.infer<typeof ListBillsInputSchema>;
export type GetBillInput = z.infer<typeof GetBillInputSchema>;
export type CreateBillInput = z.infer<typeof CreateBillInputSchema>;
export type UpdateBillInput = z.infer<typeof UpdateBillInputSchema>;
export type ListEstimatesInput = z.infer<typeof ListEstimatesInputSchema>;
export type GetEstimateInput = z.infer<typeof GetEstimateInputSchema>;
export type CreateEstimateInput = z.infer<typeof CreateEstimateInputSchema>;
export type TransitionEstimateInput = z.infer<typeof TransitionEstimateInputSchema>;
export type ListRecurringInvoicesInput = z.infer<typeof ListRecurringInvoicesInputSchema>;
export type GetRecurringInvoiceInput = z.infer<typeof GetRecurringInvoiceInputSchema>;
export type ListPriceListItemsInput = z.infer<typeof ListPriceListItemsInputSchema>;
export type GetPriceListItemInput = z.infer<typeof GetPriceListItemInputSchema>;
export type CreatePriceListItemInput = z.infer<typeof CreatePriceListItemInputSchema>;
export type SearchToolsInput = z.infer<typeof SearchToolsInputSchema>;
export type CallToolInput = z.infer<typeof CallToolInputSchema>;
export type PrepareAttachmentUploadInput = z.infer<typeof PrepareAttachmentUploadInputSchema>;
export type AttachmentInput = z.infer<typeof AttachmentSchema>;

// Gap-coverage schemas
export * from "./gaps.js";
