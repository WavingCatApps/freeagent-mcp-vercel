/**
 * Server-side access modes and human-confirmation policy.
 *
 * FreeAgent OAuth has no scopes: a token inherits the authorising user's
 * permission level. Least privilege therefore lives in this process, via
 * FREEAGENT_ACCESS_MODE, without changing FreeAgent or the MCP token format.
 *
 * Modes:
 * - read  — list/get tools only
 * - books — day-to-day bookkeeping writes; hides deletes, outbound email,
 *           Direct Debit, tax/payroll filing, account locks, journals, user
 *           admin, CIS, and sales-tax period writes
 * - full  — the complete catalog (default, preserves existing deployments)
 */

import { z } from "zod";
import type { ToolDefinition } from "./register.js";

export const ACCESS_MODES = ["read", "books", "full"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];

export const ConfirmInputSchema = z
  .boolean()
  .optional()
  .describe(
    "Set true only after the user has explicitly approved this exact action in this conversation. Ignored when the client supports MCP elicitation — the server always asks the person directly in that case."
  );

/**
 * Tools that stay hidden unless FREEAGENT_ACCESS_MODE=full.
 * Includes every delete plus outbound, payment, filing, and admin writes.
 */
export const FULL_ONLY_TOOL_NAMES: ReadonlySet<string> = new Set([
  "freeagent_delete_contact",
  "freeagent_delete_bill",
  "freeagent_delete_project",
  "freeagent_delete_task",
  "freeagent_delete_expense",
  "freeagent_delete_price_list_item",
  "freeagent_delete_timeslip",
  "freeagent_delete_category",
  "freeagent_delete_invoice",
  "freeagent_delete_estimate",
  "freeagent_delete_bank_account",
  "freeagent_delete_bank_transaction_explanation",
  "freeagent_delete_credit_note",
  "freeagent_delete_credit_note_reconciliation",
  "freeagent_delete_note",
  "freeagent_delete_attachment",
  "freeagent_delete_all_bank_transaction_explanation_attachments",
  "freeagent_delete_journal_set",
  "freeagent_delete_capital_asset_type",
  "freeagent_delete_property",
  "freeagent_delete_account_lock",
  "freeagent_delete_sales_tax_period",
  "freeagent_delete_user",
  "freeagent_send_invoice_email",
  "freeagent_send_estimate_email",
  "freeagent_send_credit_note_email",
  "freeagent_direct_debit_invoice",
  "freeagent_transition_vat_return",
  "freeagent_transition_vat_return_payment",
  "freeagent_transition_corporation_tax_return",
  "freeagent_transition_final_accounts_report",
  "freeagent_transition_income_tax_return",
  "freeagent_transition_income_tax_return_payment",
  "freeagent_transition_payroll_payment",
  "freeagent_set_account_lock",
  "freeagent_create_journal_set",
  "freeagent_update_journal_set",
  "freeagent_create_user",
  "freeagent_update_user",
  "freeagent_update_cis_settings",
  "freeagent_create_sales_tax_period",
  "freeagent_update_sales_tax_period",
]);

const CONFIRMATION_SUFFIX =
  " Requires human confirmation: the server asks via MCP elicitation when the client supports it; otherwise pass confirm=true only after the user explicitly approves this exact action.";

export function resolveAccessMode(
  raw: string | undefined = process.env.FREEAGENT_ACCESS_MODE
): AccessMode {
  if (raw === undefined || raw.trim() === "") return "full";
  const normalised = raw.trim().toLowerCase();
  switch (normalised) {
    case "read":
    case "books":
    case "full":
      return normalised;
    default:
      // Fail closed: an unrecognised value must not silently reopen the catalog.
      return "read";
  }
}

export function toolRequiresHumanConfirmation(toolName: string): boolean {
  return FULL_ONLY_TOOL_NAMES.has(toolName);
}

export function isToolAllowed(tool: ToolDefinition, mode: AccessMode = resolveAccessMode()): boolean {
  switch (mode) {
    case "full":
      return true;
    case "read":
      return tool.annotations.readOnlyHint;
    case "books":
      return !FULL_ONLY_TOOL_NAMES.has(tool.name);
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

export function accessDeniedMessage(toolName: string, mode: AccessMode = resolveAccessMode()): string {
  switch (mode) {
    case "read":
      return (
        `Tool ${toolName} is not available in FREEAGENT_ACCESS_MODE=read. ` +
        "This deployment only exposes read-only tools. Set FREEAGENT_ACCESS_MODE=books or full to allow writes."
      );
    case "books":
      return (
        `Tool ${toolName} is not available in FREEAGENT_ACCESS_MODE=books. ` +
        "Deletes, outbound email, Direct Debit, tax/payroll filing, account locks, journals, user admin, CIS, and sales-tax period writes need FREEAGENT_ACCESS_MODE=full."
      );
    case "full":
      return `Tool ${toolName} is not available in FREEAGENT_ACCESS_MODE=full.`;
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

export function withConfirmationSchema(tool: ToolDefinition): ToolDefinition {
  if (!toolRequiresHumanConfirmation(tool.name)) return tool;
  const description = tool.description.includes("Requires human confirmation")
    ? tool.description
    : `${tool.description}${CONFIRMATION_SUFFIX}`;
  return {
    ...tool,
    description,
    inputSchema: {
      ...(tool.inputSchema as Record<string, unknown>),
      confirm: ConfirmInputSchema,
    },
  };
}

export function visibleToolDefinitions(
  catalog: ToolDefinition[],
  mode: AccessMode = resolveAccessMode()
): ToolDefinition[] {
  return catalog.filter((tool) => isToolAllowed(tool, mode)).map(withConfirmationSchema);
}

export function stripConfirmFlag(params: unknown): Record<string, unknown> {
  if (params == null || typeof params !== "object" || Array.isArray(params)) {
    return {};
  }
  const rest = { ...(params as Record<string, unknown>) };
  delete rest.confirm;
  return rest;
}

export function readConfirmFlag(params: unknown): boolean {
  if (params == null || typeof params !== "object" || Array.isArray(params)) {
    return false;
  }
  return (params as Record<string, unknown>).confirm === true;
}
