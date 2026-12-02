/**
 * Type definitions for FreeAgent API
 */

export interface FreeAgentContact {
  url: string;
  first_name?: string;
  last_name?: string;
  organisation_name?: string;
  email?: string;
  phone_number?: string;
  mobile?: string;
  address1?: string;
  address2?: string;
  address3?: string;
  town?: string;
  region?: string;
  postcode?: string;
  country?: string;
  contact_name_on_invoices?: boolean;
  default_payment_terms_in_days?: number;
  charge_sales_tax?: string;
  active_projects_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentInvoice {
  url: string;
  contact: string;
  project?: string;
  invoice_items?: FreeAgentInvoiceItem[];
  dated_on: string;
  due_on?: string;
  reference?: string;
  currency: string;
  exchange_rate?: string;
  net_value: string;
  sales_tax_value: string;
  total_value: string;
  paid_value?: string;
  due_value?: string;
  status: string;
  comments?: string;
  discount_percent?: string;
  payment_terms_in_days?: number;
  ec_status?: string;
  written_off_date?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentInvoiceItem {
  item_type: string;
  description: string;
  price: string;
  quantity: string;
  sales_tax_rate?: string;
}

export interface FreeAgentExpense {
  url: string;
  user: string;
  category: string;
  dated_on: string;
  gross_value: string;
  currency?: string;
  sales_tax_value?: string;
  sales_tax_rate?: string;
  sales_tax_status?: string;
  description?: string;
  receipt_reference?: string;
  manual_sales_tax_amount?: string;
  ec_status?: string;
  project?: string;
  attachment?: string;
  attachment_count?: number;
  miles?: string;
  mileage?: string;
  vehicle_type?: string;
  engine_type?: string;
  engine_size?: string;
  initial_mileage?: string;
  mileage_type?: string;
  reclaim_mileage?: boolean;
  rebill_type?: string;
  rebilled_on_invoice?: string;
  recurring?: boolean;
  next_recurs_on?: string;
  recurring_end_date?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentProject {
  url: string;
  contact: string;
  name: string;
  budget: string;
  is_ir35: boolean;
  status: string;
  budget_units: string;
  currency?: string;
  normal_billing_rate?: string;
  billing_period?: string;
  hours_per_day?: string;
  starts_on?: string;
  ends_on?: string;
  contract_po_reference?: string;
  include_unbilled_time_in_profitability?: boolean;
  is_deletable?: boolean;
  uses_project_invoice_sequence?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentBankAccount {
  url: string;
  name: string;
  type: string;
  currency: string;
  opening_balance: string;
  current_balance?: string;
  is_personal?: boolean;
  is_primary?: boolean;
  is_active?: boolean;
  bank_name?: string;
  account_number?: string;
  sort_code?: string;
  iban?: string;
  bic?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentBankTransaction {
  url: string;
  bank_account: string;
  dated_on: string;
  gross_value: string;
  amount?: string;
  description?: string;
  unexplained_amount?: string;
  is_manual?: boolean;
  /**
   * Nested explanations may be URL strings (list) or full objects (get).
   * Under X-Api-Version 2026-09-01, objects include `attachments: [{ url }]`.
   */
  bank_transaction_explanations?: Array<string | FreeAgentBankTransactionExplanation>;
  uploaded_at?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentCompany {
  url: string;
  name: string;
  subdomain: string;
  type: string;
  currency: string;
  mileage_units: string;
  company_start_date: string;
  freeagent_start_date: string;
  first_accounting_year_end: string;
  company_registration_number?: string;
  sales_tax_registration_status: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentUser {
  url: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  permission_level: number;
  opening_mileage?: number;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentCategory {
  url: string;
  description: string;
  nominal_code: string;
  group_description?: string;
  allowable_for_tax?: boolean;
  tax_reporting_name?: string;
  auto_sales_tax_rate?: number;
  bank_account?: string;
  capital_asset_type?: string;
  user?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentTask {
  url: string;
  project: string;
  name: string;
  status: string;
  is_billable: boolean;
  billing_rate?: string;
  billing_period?: string;
  currency?: string;
  is_deletable?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentTimeslip {
  url: string;
  user: string;
  project: string;
  task: string;
  dated_on: string;
  hours: string;
  comment?: string;
  billed_on_invoice?: string;
  attachment_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentAttachmentSummary {
  url?: string;
  content_src?: string;
  content_type?: string;
  file_name?: string;
  file_size?: number;
  description?: string;
  expires_at?: string;
}

/** URL-only attachment ref as returned on explanations under X-Api-Version 2026-09-01. */
export interface FreeAgentAttachmentRef {
  url: string;
}

export interface FreeAgentBankTransactionExplanation {
  url: string;
  bank_transaction: string;
  /** Present on list/get explanation payloads from FreeAgent. */
  bank_account?: string;
  dated_on: string;
  gross_value: string;
  description?: string;
  category?: string;
  ec_status?: string;
  receipt_reference?: string;
  marked_for_review?: boolean;
  paid_invoice?: string;
  paid_bill?: string;
  paid_user?: string;
  transfer_bank_account?: string;
  project?: string;
  sales_tax_rate?: string;
  sales_tax_value?: string;
  attachment_count?: number;
  /**
   * Prefer `attachments` (X-Api-Version 2026-09-01+). Singular `attachment`
   * is omitted once that version is the platform default (1 Dec 2026).
   */
  attachment?: FreeAgentAttachmentSummary;
  /** Under 2026-09-01, list/get explanations return `{ url }` only per item. */
  attachments?: FreeAgentAttachmentRef[];
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentBillItem {
  url?: string;
  bill?: string;
  category?: string;
  description?: string;
  quantity?: string;
  unit?: string;
  sales_tax_rate?: string;
  sales_tax_value?: string;
  total_value?: string;
  total_value_ex_tax?: string;
}

export interface FreeAgentBill {
  url: string;
  contact: string;
  reference?: string;
  dated_on: string;
  due_on?: string;
  currency?: string;
  exchange_rate?: string;
  net_value?: string;
  sales_tax_value?: string;
  total_value: string;
  paid_value?: string;
  due_value?: string;
  status?: string;
  comments?: string;
  bill_items?: FreeAgentBillItem[];
  category?: string;
  ec_status?: string;
  payment_terms_in_days?: number;
  attachment?: FreeAgentAttachmentSummary;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentEstimateItem {
  item_type: string;
  description: string;
  price: string;
  quantity: string;
  sales_tax_rate?: string;
}

export interface FreeAgentEstimate {
  url: string;
  contact: string;
  project?: string;
  reference?: string;
  dated_on: string;
  expires_on?: string;
  currency?: string;
  net_value?: string;
  sales_tax_value?: string;
  total_value?: string;
  status?: string;
  discount_percent?: string;
  comments?: string;
  terms_and_conditions?: string;
  payment_terms_in_days?: number;
  estimate_items?: FreeAgentEstimateItem[];
  ec_status?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentRecurringInvoiceItem {
  item_type: string;
  description: string;
  price: string;
  quantity: string;
  sales_tax_rate?: string;
}

export interface FreeAgentRecurringInvoice {
  url: string;
  contact: string;
  project?: string;
  frequency?: string;
  next_recurs_on?: string;
  ends_on?: string;
  status?: string;
  currency?: string;
  reference?: string;
  payment_terms_in_days?: number;
  comments?: string;
  total_value?: string;
  recurring_invoice_items?: FreeAgentRecurringInvoiceItem[];
  invoice_items?: FreeAgentRecurringInvoiceItem[];
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentPriceListItem {
  url: string;
  item_type: string;
  description: string;
  price: string;
  sales_tax_rate?: string;
  category?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FreeAgentApiErrorItem {
  message?: string;
  [key: string]: unknown;
}

export interface FreeAgentApiError {
  message: string;
  errors?: FreeAgentApiErrorItem[] | Record<string, string[] | string | FreeAgentApiErrorItem>;
}

export interface PaginationInfo {
  page: number;
  per_page: number;
  total_count?: number;
  has_more: boolean;
  next_page?: number;
}
