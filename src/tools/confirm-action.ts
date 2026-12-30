/**
 * Human confirmation for high-impact FreeAgent tools.
 *
 * Approval must come from the person through MCP elicitation. A confirm flag
 * supplied by the agent is ignored: the model cannot approve its own deletes,
 * emails, Direct Debit, filing, or admin writes. If the client cannot show a
 * confirmation prompt, the action is refused.
 */

import type { ToolContext, ToolDefinition } from "./register.js";
import {
  stripConfirmFlag,
  toolRequiresHumanConfirmation,
} from "./access-policy.js";

const SUMMARY_KEYS = [
  "invoice_id",
  "estimate_id",
  "credit_note_id",
  "contact_id",
  "bill_id",
  "project_id",
  "task_id",
  "expense_id",
  "timeslip_id",
  "bank_account_id",
  "bank_transaction_explanation_id",
  "attachment_id",
  "journal_set_id",
  "user_id",
  "period_ends_on",
  "payment_date",
  "lock_date",
  "action",
  "to",
  "cc",
  "subject",
  "nominal_code",
  "sales_tax_period_id",
] as const;

export function summariseHighImpactAction(
  tool: ToolDefinition,
  params: Record<string, unknown>
): string {
  const details = SUMMARY_KEYS.flatMap((key) => {
    const value = params[key];
    if (value === undefined || value === null || value === "") return [];
    return [`${key}=${String(value)}`];
  });
  const detailText = details.length > 0 ? ` (${details.join(", ")})` : "";
  return `${tool.title}${detailText}`;
}

function elicitationUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /does not support form elicitation|does not support url elicitation|elicitation/i.test(
    message
  );
}

function confirmationUnavailableMessage(tool: ToolDefinition, summary: string): string {
  return (
    `${tool.name} needs approval from the person using this client (${summary}). ` +
    "This client cannot show an MCP confirmation prompt, so the action was not run. " +
    "A confirm flag sent by the agent is not accepted. " +
    "Use a client that supports elicitation, set FREEAGENT_ACCESS_MODE=books to hide this tool, " +
    "or perform the action in FreeAgent."
  );
}

/**
 * Enforce confirmation for a high-impact tool. Returns params with `confirm`
 * stripped so the original strict Zod schemas still accept the call.
 */
export async function ensureHumanConfirmation(
  tool: ToolDefinition,
  params: unknown,
  ctx: ToolContext
): Promise<Record<string, unknown>> {
  const safeParams =
    params != null && typeof params === "object" && !Array.isArray(params)
      ? (params as Record<string, unknown>)
      : {};

  if (!toolRequiresHumanConfirmation(tool.name)) {
    return stripConfirmFlag(safeParams);
  }

  const summary = summariseHighImpactAction(tool, safeParams);

  if (!ctx.clientSupportsElicitation) {
    throw new Error(confirmationUnavailableMessage(tool, summary));
  }

  try {
    const result = await ctx.elicit({
      message: `Confirm this FreeAgent action? ${summary}. This can send, file, collect payment, lock the books, or permanently delete data.`,
      requestedSchema: {
        type: "object",
        properties: {
          decision: {
            type: "string",
            title: "Decision",
            description: "Approve only if you want this exact action to run now.",
            oneOf: [
              { const: "approve", title: "Yes, do this" },
              { const: "reject", title: "No, stop" },
            ],
          },
        },
        required: ["decision"],
      },
    });

    if (result.action !== "accept" || result.content?.decision !== "approve") {
      throw new Error(
        `Confirmation ${result.action === "cancel" ? "cancelled" : "declined"}; ${tool.name} was not run.`
      );
    }
    return stripConfirmFlag(safeParams);
  } catch (error) {
    if (elicitationUnavailable(error)) {
      throw new Error(confirmationUnavailableMessage(tool, summary));
    }
    throw error;
  }
}
