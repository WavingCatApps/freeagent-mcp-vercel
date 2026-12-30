/**
 * Human confirmation for high-impact FreeAgent tools.
 *
 * When the MCP client supports form elicitation, the server always asks the
 * person and ignores a model-supplied confirm flag. When elicitation is not
 * available (common on this server's stateless Vercel JSON transport), the
 * call proceeds only if confirm=true is passed after the user approved it.
 */

import type { ToolContext, ToolDefinition } from "./register.js";
import {
  readConfirmFlag,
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

  if (ctx.clientSupportsElicitation) {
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
      if (!elicitationUnavailable(error)) {
        throw error;
      }
      // Transport or client cannot complete elicitation; fall through to confirm=true.
    }
  }

  if (readConfirmFlag(safeParams)) {
    return stripConfirmFlag(safeParams);
  }

  throw new Error(
    `${tool.name} needs human confirmation before it runs (${summary}). ` +
      "Ask the user to approve this exact action, then retry with confirm=true. " +
      "Do not set confirm=true unless the user has explicitly approved it."
  );
}
